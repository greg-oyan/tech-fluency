import { readdirSync, readFileSync } from 'node:fs';
import Ajv from 'ajv';

const content = new URL('../content/', import.meta.url);
const ajv = new Ajv({ allErrors: true });

function readJSON(path) {
  try {
    return JSON.parse(readFileSync(new URL(path, content), 'utf8'));
  } catch (error) {
    throw new Error(`${path}: ${error.message}`);
  }
}

function checkSchema(path, validate) {
  const data = readJSON(path);
  if (!validate(data)) throw new Error(`${path}: ${ajv.errorsText(validate.errors)}`);
  return data;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function validatePracticeContent() {
  const simulation = checkSchema('simulation.json', ajv.compile(readJSON('schema/simulation.schema.json')));
  const artifacts = checkSchema('artifacts.json', ajv.compile(readJSON('schema/artifacts.schema.json')));
  const choices = new Map();
  assert(Object.values(simulation.initial).every(value => value >= 0), 'Simulation: initial meters cannot be negative');
  simulation.days.forEach((day, index) => {
    assert(day.day === index + 1, 'Simulation: days must be in order from 1 to 10');
    for (const { choice } of day.callouts) {
      assert(choices.has(choice), `Simulation day ${day.day}: callout must reference an earlier choice (${choice})`);
    }
    for (const { id } of day.choices) {
      assert(!choices.has(id), `Simulation: duplicate choice ID (${id})`);
      choices.set(id, day.day);
    }
  });
  for (const { refs } of simulation.retrospective) {
    assert(refs.every(id => choices.has(id)), 'Simulation: unknown retrospective choice');
    const referencedDays = new Set(refs.map(id => choices.get(id)));
    assert(simulation.days.filter(day => referencedDays.has(day.day))
      .every(day => day.choices.every(choice => refs.includes(choice.id))),
    'Simulation: retrospective sections must cover every branch of any referenced day');
  }
  assert(new Set(artifacts.map(artifact => artifact.id)).size === 4, 'Artifacts: expected one of each artifact kind');
  const architecture = artifacts.find(artifact => artifact.id === 'architecture');
  assert(architecture.notes.map(note => note.title).join('|') === 'Client|CDN|API Gateway|App Service|Database|Queue|Auth',
    'Artifacts: architecture annotations must match diagram layers in order');
  const board = artifacts.find(artifact => artifact.id === 'sprint-board');
  assert(board.columns.map(column => column.title).join('|') === 'Backlog|In Progress|In Review|Blocked|Done',
    'Artifacts: sprint board columns must appear in workflow order');
  console.log(`Validated ${simulation.days.length} simulation days and ${artifacts.length} illustrative artifacts.`);
}

function validateContent() {
  const modules = checkSchema('modules.json', ajv.compile(readJSON('schema/modules.schema.json')));
  const placement = checkSchema('placement.json', ajv.compile(readJSON('schema/placement.schema.json')));
  const lessonSchema = ajv.compile(readJSON('schema/lesson.schema.json'));
  const moduleIds = new Set();
  const lessonIds = new Set();
  const files = new Set(readdirSync(new URL('lessons/', content)).filter(file => file.endsWith('.json')));

  for (const module of modules) {
    assert(!moduleIds.has(module.id), `Duplicate module ID: ${module.id}`);
    moduleIds.add(module.id);
    const options = module.scenario?.options ?? [];
    assert(new Set(options.map(option => option.id)).size === options.length,
      `Module ${module.id}: duplicate scenario option IDs`);
    assert(module.quiz.questions.length >= 8, `Module ${module.id}: at least eight quiz questions are required`);
    for (const question of module.quiz.questions) {
      assert(question.correct < question.options.length, `Module ${module.id}: quiz answer index out of range`);
    }
    for (const date of [module.lastReviewed, ...(module.changelog ?? []).map(entry => entry.date)].filter(Boolean)) {
      const parsed = new Date(date);
      assert(Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === date,
        `Module ${module.id}: invalid review date ${date}`);
    }
    for (const { id, title } of module.lessons) {
      assert(!lessonIds.has(id), `Duplicate lesson ID: ${id}`);
      lessonIds.add(id);
      assert(id.split('.')[0] === String(module.id), `Lesson ${id}: ID does not match module ${module.id}`);
      const filename = `${id.replace('.', '-')}.json`;
      assert(files.delete(filename), `Missing lesson file: lessons/${filename}`);
      const lesson = checkSchema(`lessons/${filename}`, lessonSchema);
      assert(lesson.id === id && lesson.moduleId === module.id && lesson.title === title,
        `lessons/${filename}: ID, module ID, or title does not match modules.json`);
    }
  }
  assert(files.size === 0, `Orphan lesson files: ${[...files].sort().join(', ')}`);
  const remainingModules = new Set(moduleIds);
  for (const question of placement) {
    assert(remainingModules.delete(question.moduleId),
      `Placement: unknown or repeated module ID ${question.moduleId}`);
    assert(question.correct < question.options.length, `Placement module ${question.moduleId}: answer index out of range`);
  }
  assert(remainingModules.size === 0, 'Placement: each module must have a question');
  const guides = checkSchema('facilitator-guides.json', ajv.compile(readJSON('schema/facilitator-guides.schema.json')));
  const unguidedModules = new Set(moduleIds);
  for (const guide of guides) {
    assert(unguidedModules.delete(guide.moduleId), `Facilitator guides: unknown or repeated module ID ${guide.moduleId}`);
  }
  assert(unguidedModules.size === 0, 'Facilitator guides: each module needs a guide');
  console.log(`Validated ${guides.length} facilitator discussion guides.`);
  validatePracticeContent();
  console.log(`Validated ${moduleIds.size} modules and ${lessonIds.size} lessons.`);
  console.log(`Validated ${placement.length} placement questions.`);
}

try {
  validateContent();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
