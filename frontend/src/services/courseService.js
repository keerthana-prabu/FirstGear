// Course catalog service.

import { Course } from '../borm/index.js';

// In the database `includes` is one text field, one item per line. The pages want a list.
export function normaliseCourse(record) {
  if (!record) return null;
  const r = typeof record.toJSON === 'function' ? record.toJSON() : record;
  return {
    id: r.id,
    name: r.name,
    vehicle_type: r.vehicle_type,
    price: r.price,
    price_type: r.price_type,
    lessons_count: r.lessons_count || null,
    lesson_minutes: r.lesson_minutes,
    description: r.description,
    includes: String(r.includes || '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean),
  };
}

export async function fetchCourses() {
  const rows = await Course.findAll({ sort: 'created' });
  return rows.map(normaliseCourse);
}

export async function fetchCourse(id) {
  const row = await Course.findById(id);
  return row ? normaliseCourse(row) : null;
}
