import {
  classSectionKey,
  isStaffRole,
  type Award,
  type Branch,
  type Quest,
  type QuestProgress,
  type StudentProfile,
  type Topic,
  type UploadRecord,
  type UserRole,
} from '../src/schemas/domain.ts';

/**
 * Authoritative Multi-Tenant RBAC & Row-Level Security (RLS) Policy Engine.
 * Mirrors supabase/migrations/202612190002_rls_policies.sql rule-for-rule.
 */

export interface AuthActor {
  readonly userId: string;
  readonly schoolId: string;
  readonly role: UserRole;
  readonly className?: string;
  readonly section?: string;
  readonly assignedClasses?: ReadonlyArray<string>;
}

export function teacherAssignedToClass(
  actor: AuthActor,
  className: string,
  section: string,
): boolean {
  if (actor.role === 'super_admin') return true;
  if (actor.role !== 'teacher') return false;
  const target = classSectionKey(className, section);
  return Boolean(actor.assignedClasses?.some((c) => c.toUpperCase() === target));
}

export function canReadStudentProfile(
  actor: AuthActor,
  target: StudentProfile,
): boolean {
  if (actor.schoolId !== target.schoolId) return false;
  if (actor.role === 'student') return actor.userId === target.userId;
  return teacherAssignedToClass(actor, target.className, target.section);
}

export function canReadQuestProgress(
  actor: AuthActor,
  progress: QuestProgress,
  targetProfile?: StudentProfile,
): boolean {
  if (actor.schoolId !== progress.schoolId) return false;
  if (actor.role === 'student') return actor.userId === progress.studentId;
  if (actor.role === 'super_admin') return true;
  if (!targetProfile) return false;
  return teacherAssignedToClass(actor, targetProfile.className, targetProfile.section);
}

export function canWriteQuestProgress(
  actor: AuthActor,
  targetStudentId: string,
  targetSchoolId: string,
): boolean {
  // Staff may preview quests in a sandbox that writes NO progress.
  if (actor.role !== 'student') return false;
  if (actor.schoolId !== targetSchoolId) return false;
  return actor.userId === targetStudentId;
}

export function canReadUpload(
  actor: AuthActor,
  upload: UploadRecord,
  ownerProfile?: StudentProfile,
): boolean {
  if (actor.schoolId !== upload.schoolId) return false;
  if (actor.role === 'student') return actor.userId === upload.ownerId;
  if (actor.role === 'super_admin') return true;
  if (!ownerProfile) return false;
  return teacherAssignedToClass(actor, ownerProfile.className, ownerProfile.section);
}

export function canReadAward(
  actor: AuthActor,
  award: Award,
  studentProfile?: StudentProfile,
): boolean {
  if (actor.schoolId !== award.schoolId) return false;
  if (actor.role === 'student') return actor.userId === award.studentId;
  if (actor.role === 'super_admin') return true;
  if (!studentProfile) return false;
  return teacherAssignedToClass(actor, studentProfile.className, studentProfile.section);
}

export function canReadQuest(
  actor: AuthActor,
  quest: Quest,
  topic: Topic,
): boolean {
  if (actor.schoolId !== quest.schoolId || actor.schoolId !== topic.schoolId) return false;
  if (isStaffRole(actor.role)) return true;

  if (topic.ownerId === actor.userId) return true;
  if (topic.status !== 'published' || topic.visibility !== 'class') return false;
  if (topic.targetClasses.includes('ALL')) return true;
  return Boolean(actor.className && topic.targetClasses.includes(actor.className));
}

export function canManageBranch(actor: AuthActor, branch: Branch): boolean {
  return isStaffRole(actor.role) && actor.schoolId === branch.schoolId;
}

export function canManageRoster(actor: AuthActor, targetSchoolId: string): boolean {
  return isStaffRole(actor.role) && actor.schoolId === targetSchoolId;
}

export function canViewAuditLog(actor: AuthActor, targetSchoolId: string): boolean {
  return actor.role === 'super_admin' && actor.schoolId === targetSchoolId;
}

export function canExportOrDeleteStudent(actor: AuthActor, targetSchoolId: string): boolean {
  return actor.role === 'super_admin' && actor.schoolId === targetSchoolId;
}

export function canManageConsent(actor: AuthActor, targetSchoolId: string): boolean {
  return actor.role === 'super_admin' && actor.schoolId === targetSchoolId;
}

export function canAccessRolePath(role: UserRole | null, pathname: string): boolean {
  if (pathname.startsWith('/admin')) return role !== null && isStaffRole(role);
  if (pathname.startsWith('/student')) return role === 'student';
  if (pathname === '/quest') return role !== null;
  return true;
}
