export const ROW_LIMIT = 900;

export const CLASS_SELECT = `
        id,
        title,
        day_of_week,
        start_time,
        end_time,
        location_id,
        colour,
        locations(name, address),
        coaches(profiles(full_name)),
        student_class_enrolments(student_id, is_active, enrolled_at, unenrolled_at, students(full_name))
      `;
