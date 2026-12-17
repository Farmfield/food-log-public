export function dayKey(time=Date.now()) {
  const d=new Date(time);
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}
export function kcal(value) {
  return typeof value==='number'&&Number.isFinite(value)&&value>=0?Math.round(value):null;
}
export function nativeIntake(raw) {
  const parsed=typeof raw==='string'?JSON.parse(raw):raw;
  const info=parsed&&parsed.data?parsed.data:parsed;
  return kcal(info&&info.dailyIntake?info.dailyIntake.calories:null);
}
export function todayEnergy(summary,date=dayKey()) {
  if(!summary||summary.date!==date)return {intakeKcal:null,burnKcal:null};
  return {intakeKcal:kcal(summary.intakeKcal),burnKcal:kcal(summary.burnKcal)};
}
export function nativeCalorieGoal(raw) {
  const parsed=typeof raw==='string'?JSON.parse(raw):raw;
  const info=parsed&&parsed.data?parsed.data:parsed;
  const goal=info&&info.code!==0&&info.dailyGoal?kcal(info.dailyGoal.calories):null;
  return goal>0?goal:null;
}
export function calorieCard(summary,exercise,date=dayKey()) {
  const {intakeKcal}=todayEnergy(summary,date);
  const goal=summary&&summary.date===date?kcal(summary.goalKcal):null;
  const goalKcal=goal>0?goal:null;
  const remainingKcal=intakeKcal!==null&&goalKcal!==null?goalKcal-intakeKcal:null;
  return {intakeKcal,goalKcal,remainingKcal,exerciseKcal:kcal(exercise),
    ringLevel:intakeKcal!==null&&goalKcal!==null?Math.max(0,Math.min(100,Math.round(intakeKcal/goalKcal*100))):0};
}
