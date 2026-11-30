/**
 * Representative construction photography used on the public demo website.
 *
 * Every image was downloaded from Wikimedia Commons, where its license was verified, then resized and
 * converted to WebP (EXIF stripped). None of these photographs depict work by the fictional demo company;
 * the site labels them as representative imagery and credits each author on /credits.
 */
export interface Photo {
  key: string;
  large: string;
  small: string;
  width: number; // of `large`
  height: number;
  smallHeight: number; // `small` is 960 px wide
  alt: string;
  subject: string;
  author: string;
  license: "CC BY 2.0" | "CC BY-SA 3.0" | "CC BY-SA 4.0";
  licenseUrl: string;
  sourceUrl: string;
}

const CC_BY_2 = "https://creativecommons.org/licenses/by/2.0/";
const CC_BY_SA_3 = "https://creativecommons.org/licenses/by-sa/3.0/";
const CC_BY_SA_4 = "https://creativecommons.org/licenses/by-sa/4.0/";

function p(
  key: string,
  w: number,
  h: number,
  smallHeight: number,
  rest: Omit<Photo, "key" | "large" | "small" | "width" | "height" | "smallHeight">,
): Photo {
  return {
    key,
    large: `/img/photos/${key}-${w}.webp`,
    small: `/img/photos/${key}-960.webp`,
    width: w,
    height: h,
    smallHeight,
    ...rest,
  };
}

export const PHOTOS = {
  pavingCrewNight: p("paving-crew-night", 1920, 1276, 638, {
    alt: "Paving crew operating an asphalt paver on an interstate at night",
    subject: "Interstate night paving operation",
    author: "Oregon Department of Transportation",
    license: "CC BY 2.0",
    licenseUrl: CC_BY_2,
    sourceUrl: "https://commons.wikimedia.org/wiki/File:I-84_Paving_(9294283234).jpg",
  }),
  rollerCompactor: p("roller-compactor", 1920, 1280, 640, {
    alt: "Operator driving a tandem roller compactor over fresh asphalt",
    subject: "Ride-on roller compactor on new asphalt",
    author: "Marc-Lautenbacher",
    license: "CC BY-SA 4.0",
    licenseUrl: CC_BY_SA_4,
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Ride-on_roller_compactor,_an_equipment_for_asphalt_pavement,_Canada.jpg",
  }),
  excavator: p("excavator", 1920, 1280, 640, {
    alt: "Hydraulic excavator lifting a bucket of soil against a blue sky",
    subject: "Excavator moving earth",
    author: "Matthew T Rader",
    license: "CC BY-SA 4.0",
    licenseUrl: CC_BY_SA_4,
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Caterpillar_330_Excavator.jpg",
  }),
  stormPipe: p("storm-pipe", 1600, 1081, 649, {
    alt: "Large corrugated storm drainage pipes laid in an excavated trench",
    subject: "Large-diameter storm pipe installation",
    author: "Tomas Castelazo",
    license: "CC BY-SA 3.0",
    licenseUrl: CC_BY_SA_3,
    sourceUrl: "https://commons.wikimedia.org/wiki/File:66_inch_pipe_installation.jpg",
  }),
  excavatorLoading: p("excavator-loading", 1920, 1440, 720, {
    alt: "Excavator loading material into a dump truck on a graded site",
    subject: "Earthwork loading on a job site",
    author: "Grendelkhan",
    license: "CC BY-SA 4.0",
    licenseUrl: CC_BY_SA_4,
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Caterpillar_325_FL_excavator_on_a_job_site.jpg",
  }),
  highwayPaving: p("highway-paving", 1920, 1275, 638, {
    alt: "Highway crew placing new travel lanes behind traffic cones",
    subject: "New highway lanes under construction",
    author: "NCDOTcommunications",
    license: "CC BY 2.0",
    licenseUrl: CC_BY_2,
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Paving_New_I-85_North_Lanes_in_Rowan_County_-_6594014783.jpg",
  }),
  goldenHourRolling: p("golden-hour-rolling", 1920, 1280, 640, {
    alt: "Roller compacting fresh asphalt on a wide road at sunrise",
    subject: "Early-morning asphalt compaction",
    author: "Oregon Department of Transportation",
    license: "CC BY 2.0",
    licenseUrl: CC_BY_2,
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Sunday_Morning_Paving_July31_2022_(52265739846).jpg",
  }),
  finishedRoad: p("finished-road", 1920, 1440, 720, {
    alt: "Newly resurfaced two-lane road with fresh yellow and white striping",
    subject: "Resurfaced road with new pavement markings",
    author: "Famartin",
    license: "CC BY-SA 4.0",
    licenseUrl: CC_BY_SA_4,
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:2016-06-16_15_14_30_View_west_along_Franklin_Farm_Road_at_Tranquility_Lane_just_after_completion_of_re-paving_and_line_painting_in_the_Franklin_Farm_section_of_Oak_Hill,_Fairfax_County,_Virginia.jpg",
  }),
} satisfies Record<string, Photo>;

export type PhotoKey = keyof typeof PHOTOS;

const BY_SERVICE_LINE: Record<string, Photo[]> = {
  ASPHALT_PAVING: [PHOTOS.rollerCompactor, PHOTOS.goldenHourRolling, PHOTOS.pavingCrewNight],
  CIVIL_SITEWORK: [PHOTOS.excavatorLoading, PHOTOS.excavator],
  DRAINAGE_UTILITIES: [PHOTOS.stormPipe],
  STRIPING_SIGNAGE: [PHOTOS.finishedRoad],
  FACILITY_MAINTENANCE: [PHOTOS.goldenHourRolling, PHOTOS.rollerCompactor],
};

/**
 * Portfolio cards use representative imagery chosen by service line (varied deterministically by `seed`,
 * e.g. the project slug) — never presented as photographs of the project itself.
 */
export function photoForServiceLine(serviceLine: string, seed = ""): Photo {
  const options = BY_SERVICE_LINE[serviceLine] ?? [PHOTOS.highwayPaving, PHOTOS.finishedRoad];
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return options[h % options.length]!;
}

export const PHOTO_NOTICE =
  "Representative photography from Wikimedia Commons — not work performed by this fictional company.";
