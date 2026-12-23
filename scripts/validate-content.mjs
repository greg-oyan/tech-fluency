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

function validateContent() {
  const modules = checkSchema('modules.json', ajv.compile(readJSON('schema/modules.schema.json')));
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
    for (const question of module.quiz?.questions ?? []) {
      assert(question.correct < question.options.length, `Module ${module.id}: quiz answer index out of range`);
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
  console.log(`Validated ${moduleIds.size} modules and ${lessonIds.size} lessons.`);
}

try {
  validateContent();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
