import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { DocModel, Section, TemplateConfig } from "./model";

const s = StyleSheet.create({
  page: {
    paddingTop: 48,
    paddingBottom: 56,
    paddingHorizontal: 44,
    fontSize: 9.5,
    fontFamily: "Helvetica",
    color: "#1f2933",
    lineHeight: 1.4,
  },
  band: { position: "absolute", top: 0, left: 0, right: 0, height: 6 },
  header: { flexDirection: "row", justifyContent: "space-between", marginBottom: 14, alignItems: "flex-end" },
  org: {
    fontSize: 9,
    color: "#52606d",
    fontFamily: "Helvetica-Bold",
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  title: { fontSize: 18, fontFamily: "Helvetica-Bold", lineHeight: 1.25, marginBottom: 4 },
  subtitle: { fontSize: 10.5, color: "#52606d", marginBottom: 10 },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: "#d9e2ec",
    paddingVertical: 6,
    marginBottom: 12,
  },
  metaCell: { width: "33%", paddingVertical: 2, paddingRight: 6 },
  metaLabel: { fontSize: 7.5, color: "#7b8794", textTransform: "uppercase" },
  metaValue: { fontSize: 9.5, fontFamily: "Helvetica-Bold" },
  h2: {
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    marginTop: 12,
    marginBottom: 5,
    paddingBottom: 2,
    borderBottomWidth: 1,
  },
  bullet: { flexDirection: "row", marginBottom: 2 },
  kvRow: { flexDirection: "row", borderBottomWidth: 0.5, borderColor: "#e4e7eb", paddingVertical: 3 },
  kvKey: { width: "38%", color: "#52606d" },
  kvVal: { width: "62%", fontFamily: "Helvetica-Bold" },
  th: {
    flexDirection: "row",
    backgroundColor: "#f0f4f8",
    borderBottomWidth: 1,
    borderColor: "#bcccdc",
    paddingVertical: 4,
  },
  tr: { flexDirection: "row", borderBottomWidth: 0.5, borderColor: "#e4e7eb", paddingVertical: 3 },
  ttot: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderColor: "#7b8794",
    paddingVertical: 4,
    fontFamily: "Helvetica-Bold",
  },
  cell: { flex: 1, paddingHorizontal: 3 },
  sigWrap: { flexDirection: "row", flexWrap: "wrap", marginTop: 10 },
  sig: { width: "50%", paddingRight: 20, marginBottom: 24 },
  sigLine: { borderBottomWidth: 1, borderColor: "#7b8794", height: 22 },
  footer: {
    position: "absolute",
    bottom: 22,
    left: 44,
    right: 44,
    fontSize: 7,
    color: "#7b8794",
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 0.5,
    borderColor: "#d9e2ec",
    paddingTop: 4,
  },
});

function SectionView({ section, accent }: { section: Section; accent: string }) {
  const heading = <Text style={[s.h2, { borderColor: accent, color: accent }]}>{section.heading}</Text>;
  switch (section.kind) {
    case "paragraph":
      return (
        <View wrap>
          {heading}
          <Text>{section.text}</Text>
        </View>
      );
    case "bullets":
      return (
        <View>
          {heading}
          {section.items.length === 0 ? <Text style={{ color: "#7b8794" }}>None recorded.</Text> : null}
          {section.items.map((it, i) => (
            <View key={i} style={s.bullet}>
              <Text style={{ width: 10 }}>•</Text>
              <Text style={{ flex: 1 }}>{it}</Text>
            </View>
          ))}
        </View>
      );
    case "kv":
      return (
        <View>
          {heading}
          {section.rows.map(([k, v], i) => (
            <View key={i} style={s.kvRow}>
              <Text style={s.kvKey}>{k}</Text>
              <Text style={s.kvVal}>{v}</Text>
            </View>
          ))}
        </View>
      );
    case "table": {
      const align = (i: number) => ({ textAlign: section.align?.[i] ?? "left" }) as const;
      return (
        <View>
          {heading}
          <View style={s.th} fixed={false}>
            {section.columns.map((c, i) => (
              <Text key={i} style={[s.cell, align(i), { fontFamily: "Helvetica-Bold", fontSize: 8 }]}>
                {c}
              </Text>
            ))}
          </View>
          {section.rows.length === 0 ? (
            <Text style={{ color: "#7b8794", paddingVertical: 4 }}>No records.</Text>
          ) : null}
          {section.rows.map((r, ri) => (
            <View key={ri} style={s.tr} wrap={false}>
              {r.map((c, i) => (
                <Text key={i} style={[s.cell, align(i)]}>
                  {c}
                </Text>
              ))}
            </View>
          ))}
          {section.totals ? (
            <View style={s.ttot}>
              {section.totals.map((c, i) => (
                <Text key={i} style={[s.cell, align(i)]}>
                  {c}
                </Text>
              ))}
            </View>
          ) : null}
        </View>
      );
    }
    case "signatures":
      return (
        <View wrap={false}>
          {heading}
          <View style={s.sigWrap}>
            {section.lines.map((l, i) => (
              <View key={i} style={s.sig}>
                <View style={s.sigLine} />
                <Text style={{ fontSize: 8, color: "#52606d", marginTop: 2 }}>{l}</Text>
              </View>
            ))}
          </View>
        </View>
      );
  }
}

export function PdfDocument({ model, config }: { model: DocModel; config: TemplateConfig }) {
  const accent = config.accentColor;
  const sections = model.sections.filter((sec) => config.sections[sec.key] !== false);
  return (
    <Document title={model.title} author={model.orgName} creator="BidWorks" producer="BidWorks">
      <Page size="LETTER" style={s.page}>
        <View style={[s.band, { backgroundColor: accent }]} fixed />
        <View style={s.header}>
          <Text style={s.org}>{model.orgName}</Text>
          <Text style={{ fontSize: 8, color: "#7b8794" }}>{config.headerText}</Text>
        </View>
        <Text style={s.title}>{model.title}</Text>
        {model.subtitle ? <Text style={s.subtitle}>{model.subtitle}</Text> : null}
        {model.meta.length ? (
          <View style={s.metaRow}>
            {model.meta.map(([k, v], i) => (
              <View key={i} style={s.metaCell}>
                <Text style={s.metaLabel}>{k}</Text>
                <Text style={s.metaValue}>{v}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {sections.map((sec) => (
          <SectionView key={sec.key} section={sec} accent={accent} />
        ))}
        <View style={s.footer} fixed>
          <Text style={{ width: "80%" }}>
            {[config.footerText, model.notice].filter(Boolean).join("  ·  ")}
          </Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export async function renderPdf(model: DocModel, config: TemplateConfig): Promise<Buffer> {
  return renderToBuffer(<PdfDocument model={model} config={config} />);
}
