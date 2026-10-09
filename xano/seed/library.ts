/**
 * Starting library: common films, developers, dev recipes and timer templates.
 *
 * Times are starting points at the stated temperature (manufacturer data sheets
 * and widely used community figures). Reciprocity exponents are approximations
 * fitted to manufacturer guidance; `reciprocity_table` holds the published points
 * where a manufacturer gives them.
 */
type Process = "bw" | "c41" | "e6";
type Point = { metered: number; corrected: number };

const BW_FORMATS = ["35mm", "120", "sheet"];
const ROLL_FORMATS = ["35mm", "120"];

const film = (
  id: number,
  name: string,
  manufacturer: string,
  process: Process,
  iso: number,
  formats: string[],
  reciprocity_p: number,
  reciprocity_notes: string,
  reciprocity_table: Point[] = [],
  reciprocity_threshold_sec = 1,
) => ({
  id,
  name,
  manufacturer,
  process,
  iso,
  formats,
  reciprocity_p,
  reciprocity_threshold_sec,
  reciprocity_table,
  reciprocity_notes,
  notes: "",
  owner_id: 0,
});

const ILFORD_NOTE = "Ilford formula: Tc = Tm^p for metered times over 1 s.";
const APPROX = "Approximate exponent; manufacturer gives no formula. Bracket long exposures.";

export const FILM_SEED = [
  film(1, "HP5 Plus", "Ilford", "bw", 400, BW_FORMATS, 1.31, ILFORD_NOTE),
  film(2, "FP4 Plus", "Ilford", "bw", 125, BW_FORMATS, 1.26, ILFORD_NOTE),
  film(3, "Delta 100", "Ilford", "bw", 100, BW_FORMATS, 1.26, ILFORD_NOTE),
  film(4, "Delta 400", "Ilford", "bw", 400, ROLL_FORMATS, 1.41, ILFORD_NOTE),
  film(5, "Delta 3200", "Ilford", "bw", 3200, ROLL_FORMATS, 1.33, ILFORD_NOTE),
  film(6, "Pan F Plus", "Ilford", "bw", 50, ROLL_FORMATS, 1.33, ILFORD_NOTE),
  film(7, "XP2 Super", "Ilford", "c41", 400, ROLL_FORMATS, 1.31, ILFORD_NOTE),
  film(8, "Tri-X 400", "Kodak", "bw", 400, BW_FORMATS, 1.54, "Kodak table: 1 s → 2 s, 10 s → 50 s, 100 s → 1200 s.", [
    { metered: 0.1, corrected: 0.1 },
    { metered: 1, corrected: 2 },
    { metered: 10, corrected: 50 },
    { metered: 100, corrected: 1200 },
  ]),
  film(9, "T-Max 100", "Kodak", "bw", 100, BW_FORMATS, 1.15, "Kodak table: 1 s → 1.3 s, 10 s → 15 s, 100 s → 200 s.", [
    { metered: 0.1, corrected: 0.1 },
    { metered: 1, corrected: 1.26 },
    { metered: 10, corrected: 15 },
    { metered: 100, corrected: 200 },
  ]),
  film(10, "T-Max 400", "Kodak", "bw", 400, BW_FORMATS, 1.24, "Kodak table: 1 s → 1.3 s, 10 s → 15 s, 100 s → 300 s.", [
    { metered: 0.1, corrected: 0.1 },
    { metered: 1, corrected: 1.26 },
    { metered: 10, corrected: 15 },
    { metered: 100, corrected: 300 },
  ]),
  film(11, "Portra 160", "Kodak", "c41", 160, BW_FORMATS, 1.35, APPROX),
  film(12, "Portra 400", "Kodak", "c41", 400, BW_FORMATS, 1.35, APPROX),
  film(13, "Ektar 100", "Kodak", "c41", 100, BW_FORMATS, 1.3, APPROX),
  film(14, "Gold 200", "Kodak", "c41", 200, ROLL_FORMATS, 1.35, APPROX),
  film(15, "Ektachrome E100", "Kodak", "e6", 100, BW_FORMATS, 1.3, APPROX),
  film(16, "Fomapan 100 Classic", "Foma", "bw", 100, BW_FORMATS, 1.6, APPROX),
  film(17, "Fomapan 400 Action", "Foma", "bw", 400, BW_FORMATS, 1.6, APPROX),
  film(18, "CineStill 800T", "CineStill", "c41", 800, ROLL_FORMATS, 1.3, APPROX),
  film(19, "CineStill 400D", "CineStill", "c41", 400, ROLL_FORMATS, 1.3, APPROX),
  film(20, "Provia 100F", "Fujifilm", "e6", 100, BW_FORMATS, 1.1, "Fujifilm: no correction up to 128 s.", [], 128),
];

const developer = (
  id: number,
  name: string,
  manufacturer: string,
  process: Process,
  dilutions: string[],
  one_shot: boolean,
  capacity_rolls_per_liter: number,
  shelf_life_days: number,
  notes = "",
) => ({ id, name, manufacturer, process, dilutions, one_shot, capacity_rolls_per_liter, shelf_life_days, notes, owner_id: 0 });

export const DEVELOPER_SEED = [
  developer(1, "D-76", "Kodak", "bw", ["stock", "1+1", "1+3"], false, 10, 180, "Stock is reusable with time compensation; diluted is one-shot."),
  developer(2, "ID-11", "Ilford", "bw", ["stock", "1+1", "1+3"], false, 10, 180, "Equivalent to D-76."),
  developer(3, "Rodinal", "Adox", "bw", ["1+25", "1+50", "1+100"], true, 0, 0, "Concentrate keeps for years."),
  developer(4, "HC-110", "Kodak", "bw", ["Dil B (1+31)", "Dil E (1+47)", "Dil H (1+63)", "1+100"], true, 0, 0),
  developer(5, "XTOL", "Kodak", "bw", ["stock", "1+1", "1+2", "1+3"], false, 10, 180),
  developer(6, "DD-X", "Ilford", "bw", ["1+4"], true, 0, 0),
  developer(7, "Ilfosol 3", "Ilford", "bw", ["1+9", "1+14"], true, 0, 0),
  developer(8, "Cs41 Color Simplified", "CineStill", "c41", ["working"], false, 24, 60, "2-bath kit; add time per roll (see batch time compensation)."),
  developer(9, "Colortec C-41", "Tetenal", "c41", ["working"], false, 12, 42),
  developer(10, "Colortec E-6 3-bath", "Tetenal", "e6", ["working"], false, 12, 28),
];

type Agitation = [initial: number, interval: number, duration: number, text: string];
const ILFORD_AG: Agitation = [10, 60, 10, "First 10 s continuous, then 4 inversions (10 s) every minute"];
const KODAK_AG: Agitation = [30, 30, 5, "First 30 s continuous, then 5 s every 30 s"];
const STD_AG: Agitation = [30, 60, 10, "First 30 s continuous, then 10 s every minute"];
const C41_AG: Agitation = [10, 30, 5, "First 10 s continuous, then 4 inversions every 30 s"];
const E6_AG: Agitation = [15, 30, 5, "First 15 s continuous, then 5 s every 30 s"];

const recipe = (
  id: number,
  film_id: number,
  developer_id: number,
  process: Process,
  dilution: string,
  ei: number,
  temp_c: number,
  time_sec: number,
  ag: Agitation,
  notes = "",
) => ({
  id,
  film_id,
  developer_id,
  process,
  dilution,
  ei,
  temp_c,
  time_sec,
  agitation: ag[3],
  agitation_initial_sec: ag[0],
  agitation_interval_sec: ag[1],
  agitation_duration_sec: ag[2],
  notes,
  owner_id: 0,
});

export const RECIPE_SEED = [
  // Ilford HP5 Plus
  recipe(1, 1, 2, "bw", "stock", 400, 20, 450, ILFORD_AG),
  recipe(2, 1, 2, "bw", "1+1", 400, 20, 780, ILFORD_AG),
  recipe(3, 1, 3, "bw", "1+50", 400, 20, 660, STD_AG),
  recipe(4, 1, 4, "bw", "Dil B (1+31)", 400, 20, 300, KODAK_AG),
  recipe(5, 1, 6, "bw", "1+4", 400, 20, 540, ILFORD_AG),
  recipe(6, 1, 6, "bw", "1+4", 800, 20, 720, ILFORD_AG, "Push +1"),
  recipe(7, 1, 6, "bw", "1+4", 1600, 20, 900, ILFORD_AG, "Push +2"),
  recipe(8, 1, 7, "bw", "1+9", 400, 20, 390, ILFORD_AG),
  recipe(9, 1, 5, "bw", "stock", 400, 20, 450, KODAK_AG),
  // Ilford FP4 Plus
  recipe(10, 2, 2, "bw", "stock", 125, 20, 510, ILFORD_AG),
  recipe(11, 2, 3, "bw", "1+50", 125, 20, 660, STD_AG),
  recipe(12, 2, 6, "bw", "1+4", 125, 20, 600, ILFORD_AG),
  recipe(13, 2, 7, "bw", "1+9", 125, 20, 270, ILFORD_AG),
  // Ilford Delta
  recipe(14, 3, 6, "bw", "1+4", 100, 20, 720, ILFORD_AG),
  recipe(15, 3, 2, "bw", "stock", 100, 20, 510, ILFORD_AG),
  recipe(16, 4, 6, "bw", "1+4", 400, 20, 480, ILFORD_AG),
  recipe(17, 4, 2, "bw", "stock", 400, 20, 570, ILFORD_AG),
  recipe(18, 5, 6, "bw", "1+4", 3200, 20, 600, ILFORD_AG),
  recipe(19, 5, 2, "bw", "stock", 3200, 20, 570, ILFORD_AG),
  recipe(20, 6, 2, "bw", "stock", 50, 20, 390, ILFORD_AG),
  // Kodak Tri-X
  recipe(21, 8, 1, "bw", "stock", 400, 20, 405, KODAK_AG),
  recipe(22, 8, 1, "bw", "1+1", 400, 20, 585, KODAK_AG),
  recipe(23, 8, 4, "bw", "Dil B (1+31)", 400, 20, 225, KODAK_AG),
  recipe(24, 8, 3, "bw", "1+50", 400, 20, 780, STD_AG),
  recipe(25, 8, 5, "bw", "stock", 400, 20, 375, KODAK_AG),
  recipe(26, 8, 1, "bw", "stock", 1600, 20, 660, KODAK_AG, "Push +2"),
  recipe(27, 8, 6, "bw", "1+4", 400, 20, 480, ILFORD_AG),
  // Kodak T-Max
  recipe(28, 9, 5, "bw", "stock", 100, 20, 420, KODAK_AG),
  recipe(29, 9, 4, "bw", "Dil B (1+31)", 100, 20, 360, KODAK_AG),
  recipe(30, 10, 1, "bw", "stock", 400, 20, 480, KODAK_AG),
  recipe(31, 10, 4, "bw", "Dil B (1+31)", 400, 20, 360, KODAK_AG),
  recipe(32, 10, 5, "bw", "stock", 400, 20, 420, KODAK_AG),
  // Foma
  recipe(33, 16, 3, "bw", "1+50", 100, 20, 540, STD_AG),
  recipe(34, 16, 1, "bw", "stock", 100, 20, 360, STD_AG),
  recipe(35, 17, 3, "bw", "1+50", 400, 20, 660, STD_AG),
  // C-41
  recipe(36, 12, 8, "c41", "working", 400, 39, 210, C41_AG),
  recipe(37, 11, 8, "c41", "working", 160, 39, 210, C41_AG),
  recipe(38, 13, 8, "c41", "working", 100, 39, 210, C41_AG),
  recipe(39, 18, 8, "c41", "working", 800, 39, 210, C41_AG),
  recipe(40, 19, 8, "c41", "working", 400, 39, 210, C41_AG),
  recipe(41, 14, 9, "c41", "working", 200, 38, 195, C41_AG),
  recipe(42, 12, 9, "c41", "working", 400, 38, 195, C41_AG),
  recipe(43, 7, 9, "c41", "working", 400, 38, 195, C41_AG),
  recipe(44, 12, 8, "c41", "working", 800, 39, 273, C41_AG, "Push +1"),
  // E-6
  recipe(45, 20, 10, "e6", "working", 100, 38, 375, E6_AG),
  recipe(46, 15, 10, "e6", "working", 100, 38, 375, E6_AG),
];

type Step = {
  key: string;
  name: string;
  duration_sec: number;
  agitation_initial_sec: number;
  agitation_interval_sec: number;
  agitation_duration_sec: number;
  is_dev: boolean;
};
const step = (key: string, name: string, duration_sec: number, ag: [number, number, number], is_dev = false): Step => ({
  key,
  name,
  duration_sec,
  agitation_initial_sec: ag[0],
  agitation_interval_sec: ag[1],
  agitation_duration_sec: ag[2],
  is_dev,
});
const NONE: [number, number, number] = [0, 0, 0];
const CONT: [number, number, number] = [-1, 0, 0]; // -1 = continuous for the whole step

export const PROCESS_TEMPLATE_SEED = [
  {
    id: 1,
    name: "B&W standard",
    process: "bw" as Process,
    is_default: true,
    owner_id: 0,
    steps: [
      step("presoak", "Pre-soak", 60, NONE),
      step("dev", "Developer", 600, [30, 60, 10], true),
      step("stop", "Stop bath", 60, CONT),
      step("fix", "Fixer", 300, [30, 60, 10]),
      step("wash", "Wash", 600, NONE),
      step("wetting", "Wetting agent", 60, NONE),
    ],
  },
  {
    id: 2,
    name: "B&W Ilford wash (water stop)",
    process: "bw" as Process,
    is_default: false,
    owner_id: 0,
    steps: [
      step("dev", "Developer", 600, [10, 60, 10], true),
      step("stop", "Water stop", 60, CONT),
      step("fix", "Fixer", 300, [10, 60, 10]),
      step("wash", "Wash (5 / 10 / 20 inversions)", 300, NONE),
      step("wetting", "Wetting agent", 60, NONE),
    ],
  },
  {
    id: 3,
    name: "C-41 (2-bath, Blix)",
    process: "c41" as Process,
    is_default: true,
    owner_id: 0,
    steps: [
      step("presoak", "Pre-heat soak", 60, CONT),
      step("dev", "Color developer", 210, [10, 30, 5], true),
      step("blix", "Blix", 480, [10, 30, 5]),
      step("wash", "Wash", 180, NONE),
      step("stabilizer", "Stabilizer", 60, NONE),
    ],
  },
  {
    id: 4,
    name: "C-41 (Bleach + Fix)",
    process: "c41" as Process,
    is_default: false,
    owner_id: 0,
    steps: [
      step("presoak", "Pre-heat soak", 60, CONT),
      step("dev", "Color developer", 195, [10, 30, 5], true),
      step("bleach", "Bleach", 390, [10, 30, 5]),
      step("wash1", "Wash", 180, NONE),
      step("fix", "Fixer", 390, [10, 30, 5]),
      step("wash2", "Wash", 180, NONE),
      step("stabilizer", "Stabilizer", 60, NONE),
    ],
  },
  {
    id: 5,
    name: "E-6 (3-bath)",
    process: "e6" as Process,
    is_default: true,
    owner_id: 0,
    steps: [
      step("presoak", "Pre-heat soak", 60, CONT),
      step("dev", "First developer", 375, [15, 30, 5], true),
      step("wash1", "Wash", 150, NONE),
      step("color_dev", "Color developer", 360, [15, 30, 5]),
      step("wash2", "Wash", 150, NONE),
      step("blix", "Blix", 360, [15, 30, 5]),
      step("wash3", "Final wash", 240, NONE),
      step("stabilizer", "Stabilizer", 60, NONE),
    ],
  },
];
