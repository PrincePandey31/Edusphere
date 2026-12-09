export type Lesson = { id: string; title: string; required: boolean; completed: boolean; unlocked: boolean };
export type Progress = { percent: number; contentComplete: boolean; lessons: Lesson[] };
export const workflowVersion = "study-plan-v1";
export function progressSummary(progress: Progress) {
  return { percent: progress.percent, contentComplete: progress.contentComplete };
}
export function availableLessons(progress: Progress) {
  return progress.lessons.filter(l => l.unlocked && !l.completed).sort((a,b) => Number(b.required)-Number(a.required)).slice(0,5).map(l => ({lessonId:l.id,title:l.title,required:l.required}));
}
export function propose(progress: Progress, minutes: number) {
  if (!Number.isInteger(minutes) || minutes < 10 || minutes > 120) throw new Error("Invalid study budget");
  const candidates = availableLessons(progress).slice(0, Math.max(1, Math.floor(minutes/10)));
  const duration = candidates.length ? Math.floor(minutes / candidates.length) : 0;
  return { version:workflowVersion, budgetMinutes:minutes, progress:progressSummary(progress), tools:["get_progress","list_available_lessons"], steps:candidates.map((l,i)=>({...l,minutes:duration+(i===0?minutes-duration*candidates.length:0)})) };
}
