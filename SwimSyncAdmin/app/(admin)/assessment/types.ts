export type ClassRow = {
  id: string;
  coach_id: string;
  location_id: string;
  title: string;
  colour: string | null;
  day_of_week: string;
  start_time: string;
  location: string | null;
  coach: string | null;
  assessed: number;
  total: number;
  blocked: number;
};
