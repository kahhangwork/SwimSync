import { readPaymentTag } from "@/lib/paymentTag.rpc";
import * as repo from "../dao/students.repo";

export async function load(tenant: string, id: string, showTag: boolean) {
  const [child, progress, scale, levels, tag] = await Promise.all([
    repo.studentDetails(tenant, id),
    repo.fetchSkillProgress(id),
    repo.fetchGradeScale(),
    repo.fetchLevelsWithSkills(),
    showTag ? readPaymentTag(tenant, id).catch(() => null) : null,
  ]);
  if (child.error || !child.data) return null;
  const skills = levels.data?.flatMap((l) => l.tenant_level_skills);
  const grades =
    progress.error || scale.error || levels.error
      ? null
      : progress.data.map((g) => ({
          id: g.skill_id,
          skill: skills?.find((s) => s.id === g.skill_id)?.label ?? "Unknown skill",
          grade: scale.data.find((s) => s.id === g.grade_level_id)?.label ?? "Unknown grade",
        }));
  return { child: child.data, grades, tag };
}
