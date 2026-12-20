// Pure course recommendation helper using real course records (no hardcoded slugs/names).

export function nextCourseSuggestion(currentCourse, allCourses = []) {
  if (!Array.isArray(allCourses) || allCourses.length === 0) return null;

  if (currentCourse?.vehicle_type === 'scooter') {
    const fixedCarCourses = allCourses
      .filter((c) => c.vehicle_type === 'car' && c.price_type === 'fixed')
      .sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));
    return fixedCarCourses[0] || null;
  }

  return allCourses.find((c) => c.price_type === 'per_lesson') || null;
}
