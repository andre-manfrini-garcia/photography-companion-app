import { query, input, s, c, inp, ref, auth, expr, cmp, col, guard, and } from "@xano/sdk";
import { userTable } from "@xano-sdk/auth";
import { films, developers, recipes, processTemplates, PROCESSES } from "../tables/library.js";
import { devSessions } from "../tables/user-data.js";
import { labApi, visibleToCaller, READ_ONLY, keepIfOmitted } from "./group.js";

const visibleRow = (tbl: typeof films | typeof developers | typeof recipes | typeof processTemplates, idInput: string, label: string, as: string) =>
  [
    s.db.query({
      table: tbl,
      where: and(expr(col("id"), "=", inp(idInput)), visibleToCaller()),
      returnType: "exists",
      as,
    }),
    s.precondition({
      expr: expr(ref(as), "=", c.bool(true)),
      error_type: "notfound",
      error: c.text(`${label} not found.`),
    }),
  ] as const;

// ───────────────────────── films ─────────────────────────

const filmInput = {
  name: input.text({ required: true, methods: ["trim"] }),
  manufacturer: input.text({ methods: ["trim"] }),
  process: input.enum(PROCESSES, { default: "bw" }),
  iso: input.int({ default: 100 }),
  formats: input.list(input.text()),
  reciprocity_p: input.decimal({ default: 1.3 }),
  reciprocity_threshold_sec: input.decimal({ default: 1 }),
  reciprocity_table: input.json(),
  reciprocity_notes: input.text(),
  notes: input.text(),
};
const filmRow = {
  name: inp("name"),
  manufacturer: inp("manufacturer"),
  process: inp("process"),
  iso: inp("iso"),
  formats: inp("formats"),
  reciprocity_p: inp("reciprocity_p"),
  reciprocity_threshold_sec: inp("reciprocity_threshold_sec"),
  reciprocity_table: inp("reciprocity_table"),
  reciprocity_notes: inp("reciprocity_notes"),
  notes: inp("notes"),
};

export const listFilms = query({
  name: "films",
  verb: "GET",
  apiGroup: labApi,
  auth: userTable,
  description: "Shared + own films; optional process and text filter",
  input: { process: input.text(), q: input.text({ methods: ["trim"] }) },
  stack: [
    s.db.query({
      table: films,
      where: and(
        visibleToCaller(),
        cmp(col("process"), "=", inp("process"), { ignoreEmpty: true }),
        cmp(col("name"), "includes", inp("q"), { ignoreEmpty: true }),
      ),
      sort: [
        { sortBy: "manufacturer", dir: "asc" },
        { sortBy: "name", dir: "asc" },
      ],
      as: "rows",
    }),
  ],
  response: ref("rows"),
});

export const createFilm = query({
  name: "films",
  verb: "POST",
  apiGroup: labApi,
  auth: userTable,
  input: filmInput,
  stack: [s.db.add({ table: films, row: { ...filmRow, owner_id: auth("id") }, as: "film" })],
  response: ref("film"),
});

export const updateFilm = query({
  name: "films/{film_id}",
  verb: "PUT",
  apiGroup: labApi,
  auth: userTable,
  input: {
    film_id: input.int({ required: true }),
    ...filmInput,
    manufacturer: input.text({ methods: ["trim"], nullable: true }),
    formats: input.list(input.text(), { nullable: true }),
    reciprocity_table: input.json({ nullable: true }),
    reciprocity_notes: input.text({ nullable: true }),
    notes: input.text({ nullable: true }),
  },
  stack: [
    s.db.get({ table: films, fieldValue: inp("film_id"), as: "film" }),
    ...guard.owner("film", "owner_id", { message: READ_ONLY, missingMessage: "Film not found." }),
    s.db.edit({
      table: films,
      fieldValue: inp("film_id"),
      row: {
        ...filmRow,
        manufacturer: keepIfOmitted("manufacturer", "film"),
        formats: keepIfOmitted("formats", "film"),
        reciprocity_table: keepIfOmitted("reciprocity_table", "film"),
        reciprocity_notes: keepIfOmitted("reciprocity_notes", "film"),
        notes: keepIfOmitted("notes", "film"),
      },
      as: "film",
    }),
  ],
  response: ref("film"),
});

export const deleteFilm = query({
  name: "films/{film_id}",
  verb: "DELETE",
  apiGroup: labApi,
  auth: userTable,
  input: { film_id: input.int({ required: true }) },
  stack: [
    s.db.get({ table: films, fieldValue: inp("film_id"), as: "film" }),
    ...guard.owner("film", "owner_id", { message: READ_ONLY, missingMessage: "Film not found." }),
    s.db.has({ table: devSessions, fieldName: "film_id", fieldValue: inp("film_id"), as: "in_log" }),
    s.precondition({
      expr: expr(ref("in_log"), "=", c.bool(false)),
      error_type: "badrequest",
      error: c.text("This film is used in your development log, so it can't be deleted."),
    }),
    s.db.bulk.delete({
      table: recipes,
      where: [expr(col("film_id"), "=", inp("film_id")), expr(col("owner_id"), "=", auth("id"))],
    }),
    s.db.del({ table: films, fieldValue: inp("film_id") }),
  ],
  response: { deleted: c.bool(true) },
});

// ───────────────────────── developers ─────────────────────────

const developerInput = {
  name: input.text({ required: true, methods: ["trim"] }),
  manufacturer: input.text({ methods: ["trim"] }),
  process: input.enum(PROCESSES, { default: "bw" }),
  dilutions: input.list(input.text()),
  one_shot: input.bool({ default: true }),
  capacity_rolls_per_liter: input.int({ default: 0 }),
  shelf_life_days: input.int({ default: 0 }),
  notes: input.text(),
};
const developerRow = {
  name: inp("name"),
  manufacturer: inp("manufacturer"),
  process: inp("process"),
  dilutions: inp("dilutions"),
  one_shot: inp("one_shot"),
  capacity_rolls_per_liter: inp("capacity_rolls_per_liter"),
  shelf_life_days: inp("shelf_life_days"),
  notes: inp("notes"),
};

export const listDevelopers = query({
  name: "developers",
  verb: "GET",
  apiGroup: labApi,
  auth: userTable,
  input: { process: input.text() },
  stack: [
    s.db.query({
      table: developers,
      where: and(visibleToCaller(), cmp(col("process"), "=", inp("process"), { ignoreEmpty: true })),
      sort: [{ sortBy: "name", dir: "asc" }],
      as: "rows",
    }),
  ],
  response: ref("rows"),
});

export const createDeveloper = query({
  name: "developers",
  verb: "POST",
  apiGroup: labApi,
  auth: userTable,
  input: developerInput,
  stack: [s.db.add({ table: developers, row: { ...developerRow, owner_id: auth("id") }, as: "developer" })],
  response: ref("developer"),
});

export const updateDeveloper = query({
  name: "developers/{developer_id}",
  verb: "PUT",
  apiGroup: labApi,
  auth: userTable,
  input: {
    developer_id: input.int({ required: true }),
    ...developerInput,
    manufacturer: input.text({ methods: ["trim"], nullable: true }),
    dilutions: input.list(input.text(), { nullable: true }),
    notes: input.text({ nullable: true }),
  },
  stack: [
    s.db.get({ table: developers, fieldValue: inp("developer_id"), as: "developer" }),
    ...guard.owner("developer", "owner_id", { message: READ_ONLY, missingMessage: "Developer not found." }),
    s.db.edit({
      table: developers,
      fieldValue: inp("developer_id"),
      row: {
        ...developerRow,
        manufacturer: keepIfOmitted("manufacturer", "developer"),
        dilutions: keepIfOmitted("dilutions", "developer"),
        notes: keepIfOmitted("notes", "developer"),
      },
      as: "developer",
    }),
  ],
  response: ref("developer"),
});

export const deleteDeveloper = query({
  name: "developers/{developer_id}",
  verb: "DELETE",
  apiGroup: labApi,
  auth: userTable,
  input: { developer_id: input.int({ required: true }) },
  stack: [
    s.db.get({ table: developers, fieldValue: inp("developer_id"), as: "developer" }),
    ...guard.owner("developer", "owner_id", { message: READ_ONLY, missingMessage: "Developer not found." }),
    s.db.has({ table: recipes, fieldName: "developer_id", fieldValue: inp("developer_id"), as: "in_recipe" }),
    s.precondition({
      expr: expr(ref("in_recipe"), "=", c.bool(false)),
      error_type: "badrequest",
      error: c.text("A recipe uses this developer. Delete the recipe first."),
    }),
    s.db.del({ table: developers, fieldValue: inp("developer_id") }),
  ],
  response: { deleted: c.bool(true) },
});

// ───────────────────────── recipes ─────────────────────────

const recipeInput = {
  film_id: input.int({ required: true }),
  developer_id: input.int({ required: true }),
  dilution: input.text({ methods: ["trim"] }),
  ei: input.int({ default: 100 }),
  temp_c: input.decimal({ default: 20 }),
  time_sec: input.int({ required: true }),
  agitation: input.text(),
  agitation_initial_sec: input.int({ default: 30 }),
  agitation_interval_sec: input.int({ default: 60 }),
  agitation_duration_sec: input.int({ default: 10 }),
  notes: input.text(),
};
const recipeRow = {
  film_id: inp("film_id"),
  developer_id: inp("developer_id"),
  process: ref("film_row.process"),
  dilution: inp("dilution"),
  ei: inp("ei"),
  temp_c: inp("temp_c"),
  time_sec: inp("time_sec"),
  agitation: inp("agitation"),
  agitation_initial_sec: inp("agitation_initial_sec"),
  agitation_interval_sec: inp("agitation_interval_sec"),
  agitation_duration_sec: inp("agitation_duration_sec"),
  notes: inp("notes"),
};
/** The film and developer must be visible to the caller; the recipe takes the film's process. */
const recipeRefsValid = () =>
  [
    ...visibleRow(films, "film_id", "Film", "film_ok"),
    ...visibleRow(developers, "developer_id", "Developer", "developer_ok"),
    s.precondition({
      expr: expr(inp("time_sec"), ">", c.int(0)),
      error_type: "inputerror",
      error: c.text("Developer time must be greater than 0."),
    }),
    s.db.get({ table: films, fieldValue: inp("film_id"), as: "film_row" }),
    guard.found("film_row", { message: "Film not found." }),
  ] as const;

export const listRecipes = query({
  name: "recipes",
  verb: "GET",
  apiGroup: labApi,
  auth: userTable,
  description: "Shared + own recipes with film and developer names",
  input: { film_id: input.int(), developer_id: input.int(), process: input.text() },
  stack: [
    s.db.query({
      table: recipes,
      bind: [
        { table: films, as: "film", join: "inner", where: expr(col("film_id"), "=", col("film.id")) },
        { table: developers, as: "dev", join: "inner", where: expr(col("developer_id"), "=", col("dev.id")) },
      ],
      where: and(
        visibleToCaller(),
        cmp(col("film_id"), "=", inp("film_id"), { ignoreEmpty: true }),
        cmp(col("developer_id"), "=", inp("developer_id"), { ignoreEmpty: true }),
        cmp(col("process"), "=", inp("process"), { ignoreEmpty: true }),
      ),
      eval: [
        { name: "film.name", as: "film_name" },
        { name: "film.manufacturer", as: "film_manufacturer" },
        { name: "film.iso", as: "film_iso" },
        { name: "dev.name", as: "developer_name" },
      ],
      sort: [
        { sortBy: "film_id", dir: "asc" },
        { sortBy: "ei", dir: "asc" },
      ],
      as: "rows",
    }),
  ],
  response: ref("rows"),
});

export const createRecipe = query({
  name: "recipes",
  verb: "POST",
  apiGroup: labApi,
  auth: userTable,
  input: recipeInput,
  stack: [
    ...recipeRefsValid(),
    s.db.add({ table: recipes, row: { ...recipeRow, owner_id: auth("id") }, as: "recipe" }),
  ],
  response: ref("recipe"),
});

export const updateRecipe = query({
  name: "recipes/{recipe_id}",
  verb: "PUT",
  apiGroup: labApi,
  auth: userTable,
  input: {
    recipe_id: input.int({ required: true }),
    ...recipeInput,
    dilution: input.text({ methods: ["trim"], nullable: true }),
    agitation: input.text({ nullable: true }),
    notes: input.text({ nullable: true }),
  },
  stack: [
    s.db.get({ table: recipes, fieldValue: inp("recipe_id"), as: "recipe" }),
    ...guard.owner("recipe", "owner_id", { message: READ_ONLY, missingMessage: "Recipe not found." }),
    ...recipeRefsValid(),
    s.db.edit({
      table: recipes,
      fieldValue: inp("recipe_id"),
      row: {
        ...recipeRow,
        dilution: keepIfOmitted("dilution", "recipe"),
        agitation: keepIfOmitted("agitation", "recipe"),
        notes: keepIfOmitted("notes", "recipe"),
      },
      as: "recipe",
    }),
  ],
  response: ref("recipe"),
});

export const deleteRecipe = query({
  name: "recipes/{recipe_id}",
  verb: "DELETE",
  apiGroup: labApi,
  auth: userTable,
  input: { recipe_id: input.int({ required: true }) },
  stack: [
    s.db.get({ table: recipes, fieldValue: inp("recipe_id"), as: "recipe" }),
    ...guard.owner("recipe", "owner_id", { message: READ_ONLY, missingMessage: "Recipe not found." }),
    s.db.del({ table: recipes, fieldValue: inp("recipe_id") }),
  ],
  response: { deleted: c.bool(true) },
});

// ───────────────────────── process templates ─────────────────────────

const templateInput = {
  name: input.text({ required: true, methods: ["trim"] }),
  process: input.enum(PROCESSES, { default: "bw" }),
  steps: input.json({ required: true }),
  is_default: input.bool({ default: false }),
};
const templateRow = {
  name: inp("name"),
  process: inp("process"),
  steps: inp("steps"),
  is_default: inp("is_default"),
};

export const listTemplates = query({
  name: "process_templates",
  verb: "GET",
  apiGroup: labApi,
  auth: userTable,
  input: { process: input.text() },
  stack: [
    s.db.query({
      table: processTemplates,
      where: and(visibleToCaller(), cmp(col("process"), "=", inp("process"), { ignoreEmpty: true })),
      sort: [
        { sortBy: "process", dir: "asc" },
        { sortBy: "owner_id", dir: "desc" },
        { sortBy: "id", dir: "asc" },
      ],
      as: "rows",
    }),
  ],
  response: ref("rows"),
});

export const createTemplate = query({
  name: "process_templates",
  verb: "POST",
  apiGroup: labApi,
  auth: userTable,
  input: templateInput,
  stack: [s.db.add({ table: processTemplates, row: { ...templateRow, owner_id: auth("id") }, as: "template" })],
  response: ref("template"),
});

export const updateTemplate = query({
  name: "process_templates/{template_id}",
  verb: "PUT",
  apiGroup: labApi,
  auth: userTable,
  input: { template_id: input.int({ required: true }), ...templateInput },
  stack: [
    s.db.get({ table: processTemplates, fieldValue: inp("template_id"), as: "template" }),
    ...guard.owner("template", "owner_id", { message: READ_ONLY, missingMessage: "Template not found." }),
    s.db.edit({ table: processTemplates, fieldValue: inp("template_id"), row: templateRow, as: "template" }),
  ],
  response: ref("template"),
});

export const deleteTemplate = query({
  name: "process_templates/{template_id}",
  verb: "DELETE",
  apiGroup: labApi,
  auth: userTable,
  input: { template_id: input.int({ required: true }) },
  stack: [
    s.db.get({ table: processTemplates, fieldValue: inp("template_id"), as: "template" }),
    ...guard.owner("template", "owner_id", { message: READ_ONLY, missingMessage: "Template not found." }),
    s.db.del({ table: processTemplates, fieldValue: inp("template_id") }),
  ],
  response: { deleted: c.bool(true) },
});

export const libraryQueries = [
  listFilms,
  createFilm,
  updateFilm,
  deleteFilm,
  listDevelopers,
  createDeveloper,
  updateDeveloper,
  deleteDeveloper,
  listRecipes,
  createRecipe,
  updateRecipe,
  deleteRecipe,
  listTemplates,
  createTemplate,
  updateTemplate,
  deleteTemplate,
];
