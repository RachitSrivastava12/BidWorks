import { describe, expect, it } from "vitest";
import {
  assertSafeWebhookUrl,
  isPrivateAddress,
  signPayload,
  validateWebhookUrlShape,
  verifySignature,
} from "@/server/automation/webhook-security";
import { decrypt, encrypt, maskSecret } from "@/lib/crypto";
import { validateUpload, sanitizeFileName } from "@/server/storage/validate";
import { toCsv, parseCsv } from "@/lib/csv";
import { parseMoneyInput, ratioPct } from "@/lib/money";
import { redactUrl } from "@/lib/logger";
import { toSafeError, NotFoundError } from "@/lib/errors";
import { buildRfc822 } from "@/server/integrations/google";

describe("webhook signatures", () => {
  const secret = "whsec_test";
  const body = JSON.stringify({ a: 1 });
  it("signs and verifies", () => {
    const h = signPayload(secret, body, 1_700_000_000);
    expect(h).toMatch(/^t=1700000000,v1=[0-9a-f]{64}$/);
    expect(verifySignature(secret, body, h, { now: 1_700_000_100 })).toEqual({ ok: true });
  });
  it("rejects tampering, wrong secrets, stale timestamps and malformed headers", () => {
    const h = signPayload(secret, body, 1_700_000_000);
    expect(verifySignature(secret, body + " ", h, { now: 1_700_000_000 }).ok).toBe(false);
    expect(verifySignature("other", body, h, { now: 1_700_000_000 }).ok).toBe(false);
    expect(verifySignature(secret, body, h, { now: 1_700_001_000 })).toEqual({
      ok: false,
      reason: "timestamp outside tolerance",
    });
    expect(verifySignature(secret, body, "garbage").ok).toBe(false);
    expect(verifySignature(secret, body, null).ok).toBe(false);
  });
});

describe("SSRF protection", () => {
  it("classifies private and reserved addresses", () => {
    for (const ip of [
      "127.0.0.1",
      "10.1.2.3",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "::1",
      "fd00::1",
      "fe80::1",
      "::ffff:127.0.0.1",
      "224.0.0.1",
    ])
      expect(isPrivateAddress(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "172.32.0.1", "52.1.2.3", "2606:4700::1111"])
      expect(isPrivateAddress(ip), ip).toBe(false);
  });
  it("validates URL shape", () => {
    expect(validateWebhookUrlShape("http://hooks.example.com/x").ok).toBe(false);
    expect(validateWebhookUrlShape("https://user:pass@hooks.example.com").ok).toBe(false);
    expect(validateWebhookUrlShape("https://localhost/x").ok).toBe(false);
    expect(validateWebhookUrlShape("https://169.254.169.254/latest").ok).toBe(false);
    expect(validateWebhookUrlShape("https://hooks.example.com:22/x").ok).toBe(false);
    expect(validateWebhookUrlShape("https://intranet/x").ok).toBe(false);
    expect(validateWebhookUrlShape("https://hooks.zapier.com/hooks/catch/1/abc").ok).toBe(true);
  });
  it("rejects hostnames that resolve to private addresses (DNS rebinding defence happens at connect)", async () => {
    await expect(
      assertSafeWebhookUrl("https://evil.example.com/x", { resolver: async () => [{ address: "10.0.0.5" }] }),
    ).rejects.toThrow(/private/);
    await expect(
      assertSafeWebhookUrl("https://mixed.example.com/x", {
        resolver: async () => [{ address: "8.8.8.8" }, { address: "127.0.0.1" }],
      }),
    ).rejects.toThrow(/private/);
    const ok = await assertSafeWebhookUrl("https://good.example.com/x", {
      resolver: async () => [{ address: "93.184.216.34" }],
    });
    expect(ok.address).toBe("93.184.216.34");
  });
});

describe("encryption", () => {
  it("round-trips and detects tampering", () => {
    const c = encrypt("refresh-token-123");
    expect(c).not.toContain("refresh-token");
    expect(decrypt(c)).toBe("refresh-token-123");
    const parts = c.split(":");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => decrypt(parts.join(":"))).toThrow();
    expect(encrypt("x")).not.toBe(encrypt("x")); // random IV
    expect(maskSecret("abcdefgh1234")).toBe("••••1234");
  });
});

describe("upload validation", () => {
  const pdf = Buffer.from("%PDF-1.7\n...");
  it("accepts matching content and rejects disguised files", () => {
    expect(validateUpload("plan.pdf", pdf, 25)).toMatchObject({ ok: true, mime: "application/pdf" });
    expect(validateUpload("plan.pdf", Buffer.from("MZ\x90\x00 executable"), 25)).toMatchObject({ ok: false });
    expect(validateUpload("run.exe", pdf, 25)).toMatchObject({ ok: false });
    expect(validateUpload("plan.pdf", Buffer.alloc(0), 25)).toMatchObject({
      ok: false,
      error: "File is empty",
    });
    expect(validateUpload("big.pdf", Buffer.concat([pdf, Buffer.alloc(2 * 1024 * 1024)]), 1)).toMatchObject({
      ok: false,
    });
    expect(validateUpload("notes.txt", Buffer.from([0x41, 0x00, 0x42]), 25)).toMatchObject({ ok: false });
  });
  it("sanitizes file names", () => {
    expect(sanitizeFileName("../../etc/passwd")).toBe("passwd");
    expect(sanitizeFileName("my<script>.pdf")).toBe("my_script_.pdf");
  });
});

describe("CSV and money utilities", () => {
  it("escapes spreadsheet formulas on export", () => {
    const csv = toCsv([{ a: '=HYPERLINK("x")', b: "-5", c: "+cmd", d: "@SUM(1)" }]);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain(",-5,");
    expect(csv).toContain("'+cmd");
    expect(csv).toContain("'@SUM");
  });
  it("parses CSV with BOM and quoted fields", () => {
    const r = parseCsv('﻿name,notes\n"Acme, Inc.","line1\nline2"\n');
    expect(r.headers).toEqual(["name", "notes"]);
    expect(r.rows[0]).toEqual({ name: "Acme, Inc.", notes: "line1\nline2" });
  });
  it("parses money input strictly", () => {
    expect(parseMoneyInput("$1,234.565")).toBe("1234.57");
    expect(() => parseMoneyInput("12abc")).toThrow();
    expect(ratioPct(1, 0)).toBeNull();
    expect(ratioPct(1, 3)?.toFixed(2)).toBe("33.33");
  });
});

describe("secret handling", () => {
  it("redacts credentials from URLs", () => {
    expect(redactUrl("https://api.sam.gov/x?api_key=SECRET&limit=1")).not.toContain("SECRET");
  });
  it("never leaks internal error details", () => {
    expect(toSafeError(new Error("password=hunter2 at db.ts:12")).message).not.toContain("hunter2");
    expect(toSafeError(new NotFoundError("Bid"))).toMatchObject({ status: 404, message: "Bid not found" });
  });
  it("prevents email header injection", () => {
    expect(() => buildRfc822("a@b.com\r\nBcc: victim@x.com", "s", "t")).toThrow();
    const raw = Buffer.from(buildRfc822("a@b.com", "Hi\r\nBcc: x@y.z", "body"), "base64url").toString();
    expect(raw).not.toMatch(/\r\nBcc:/);
  });
});
