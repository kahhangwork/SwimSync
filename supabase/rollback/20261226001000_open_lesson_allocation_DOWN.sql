DO $$
BEGIN
  LOCK TABLE private.lesson_waivers IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM private.lesson_waivers) THEN
    RAISE EXCEPTION 'Waiver history exists. Keep the compatible billing version.';
  END IF;
  DROP FUNCTION private.allocate_open_lessons(uuid,uuid[],jsonb);
  DROP FUNCTION private.open_lesson_marks(uuid,uuid[]);
  DROP TABLE private.lesson_waivers;
END;
$$;
