import { useState, useEffect, useContext, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { motion } from 'framer-motion';
import {
  ArrowLeft, GraduationCap, Users,
  Upload, Download, UserPlus, UserRoundCheck, Loader2, Calendar, ShieldCheck, Lock, Unlock, AlertTriangle,
  MessagesSquare, Archive, RotateCcw, CircleCheck, Play, MoreHorizontal, ChevronDown, Trash2
} from 'lucide-react';
import { AuthContext } from '../../context/AuthContext';
import { classApi } from '../../api/classApi';
import { teamApi } from '../../api/teamApi';
import { userApi } from '../../api/userApi';
import LoadingSkeleton from '../../components/ui/LoadingSkeleton';
import StudentTable from '../../components/class/StudentTable';
import TeamList from '../../components/class/TeamList';
import TeamMajorWarningBanner from '../../components/class/TeamMajorWarningBanner';
import GroupProjectWarningBanner from '../../components/class/GroupProjectWarningBanner';
import type { GroupProjectConsistency, GroupProjectWarning } from '../../types/groupProjectConsistency';
import TeamManagementModal from '../../components/class/TeamManagementModal';
import StudentAssignmentModal from '../../components/class/StudentAssignmentModal';
import ImportStudentsModal from '../../components/class/ImportStudentsModal';
import StudentTeamGeneratePanel from '../../components/class/StudentTeamGeneratePanel';
import TeamSuggestionTooltip from '../../components/class/TeamSuggestionTooltip';
import ReviewTeamProposalModal from '../../components/class/ReviewTeamProposalModal';
import ProjectDirectionModal from '../../components/class/ProjectDirectionModal';
import EditScheduleModal from '../../components/class/EditScheduleModal';
import AssignLectureModal from '../../components/class/AssignLectureModal';
import AssignMentorsModal from '../../components/class/AssignMentorsModal';
import ImportSemesterGroupsModal from '../../components/class/ImportSemesterGroupsModal';
import VerifyMajorModal from '../../components/class/VerifyMajorModal';
import AddStudentModal from '../../components/class/AddStudentModal';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { getTeamMemberIds, mergeTeamsWithLinkedProposals, normalizeManagedTeam, normalizeTeamProposal, resolveEffectiveTeamMajor } from '../../utils/teamManagement';
import { directoryRecordToStudent, mergeAssignmentCandidates, normalizeClassStudents } from '../../utils/studentAssignment';
import { classFeatureFlags } from '../../config/classFeatureFlags';
import { parseApiError } from '../../utils/apiError';
import { toClassViewModel, unwrapApiData } from '../../utils/classMappers';
import { getClassLifecyclePresentation, isArchivedClass, isClassReadOnly } from '../../utils/classComponentPolicy';
import { canManageClass as canManageClassPermission, hasClassRole } from '../../utils/classPermissions';
import type { ClassCompletionPreview } from '../../types/classes';
import type { StudentAssignmentMode } from '../../types/studentAssignment';
import { subscribeProjectDirectionRealtime } from '../../api/projectDirectionRealtime';
import { useTranslation } from 'react-i18next';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import { formatDateTime as fmtDateTime } from '../../i18n/format';

const mapRosterStudents = (rawStudents, currentClassId, proposals = []) => {
  const reservedTeamIds = new Map();
  proposals.forEach((proposal) => {
    const proposalStatus = String(proposal.status || '').toUpperCase();
    if (!['DRAFT', 'PENDING', 'NEEDS_REVISION', 'NEEDSREVISION'].includes(proposalStatus)) return;
    getTeamMemberIds(proposal).forEach((studentId) => reservedTeamIds.set(studentId, proposal._id));
  });

  return rawStudents.map((student, index) => {
    const effectiveMajor = resolveEffectiveTeamMajor(student.majorCode, student.profileMajorCode, student.major);
    const registeredMajor = typeof student.profileMajorCode === 'string'
      ? student.profileMajorCode.trim().toUpperCase()
      : '';
    const hasMajorMismatch = Boolean(
      effectiveMajor &&
      registeredMajor &&
      effectiveMajor !== 'UNDECLARED' &&
      registeredMajor !== 'UNDECLARED' &&
      effectiveMajor !== registeredMajor,
    );
    const studentId = student.studentId || student.id || student._id || `student-${index}`;
    return {
      _id: studentId,
      studentCode: student.rollNumber || student.studentCode,
      rollNumber: student.rollNumber || student.studentCode,
      fullName: student.fullName,
      email: student.email,
      major: effectiveMajor,
      majorCode: effectiveMajor,
      profileMajorCode: registeredMajor || null,
      hasMajorMismatch,
      majorVerificationStatus: student.majorVerificationStatus || 'Unverified',
      semesterGroupName: student.semesterGroupName || null,
      enrollmentStatus: student.enrollmentStatus || 'Active',
      classId: currentClassId,
      teamId: student.teamId || reservedTeamIds.get(studentId) || null,
      teamName: student.teamName || null,
      isTeamLeader: student.isTeamLeader || false,
    };
  });
};

const classActionTone = {
  neutral: 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-800',
  primary: 'border-primary-200 bg-primary-50 text-primary-700 hover:border-primary-300 hover:bg-primary-100',
  secondary: 'border-secondary-200 bg-secondary-50 text-secondary hover:border-secondary-300 hover:bg-secondary-100 dark:hover:bg-secondary-900/30',
  indigo: 'border-secondary-200 bg-secondary-50 text-secondary hover:border-secondary-300 hover:bg-secondary-100',
  success: 'border-green-200 bg-green-50 text-green-700 hover:border-green-300 hover:bg-green-100 dark:hover:bg-green-950/30',
  danger: 'border-red-200 bg-red-50 text-red-600 hover:border-red-300 hover:bg-red-100 dark:hover:bg-red-950/30',
};

function ClassActionButton({ icon: Icon, tone = 'neutral', loading = false, children, className = '', ...props }) {
  return (
    <button
      {...props}
      aria-busy={loading || undefined}
      className={`inline-flex min-h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold shadow-xs transition-all duration-150 hover:-translate-y-px hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25 disabled:pointer-events-none disabled:opacity-50 ${classActionTone[tone]} ${className}`}
    >
      {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : Icon ? <Icon className="h-3.5 w-3.5" /> : null}
      <span>{children}</span>
    </button>
  );
}

export default function ClassDetail() {
  const { t: tr } = useTranslation('class');
  const { confirm: confirmAction, confirmDialog } = useConfirmDialog();
  const { slug: id } = useParams();
  const navigate  = useNavigate();
  const { user }  = useContext(AuthContext);

  const [cls,      setCls]      = useState(null);
  const [students, setStudents] = useState([]);
  const [teams,    setTeams]    = useState([]);
  const [teamProposals, setTeamProposals] = useState([]);
  const [groupProjectWarnings, setGroupProjectWarnings] = useState<GroupProjectWarning[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [rosterLoadError, setRosterLoadError] = useState('');
  const [rosterRefreshing, setRosterRefreshing] = useState(false);
  const [rosterPage, setRosterPage] = useState(1);
  const [rosterPageSize] = useState(50);
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterMajor, setRosterMajor] = useState('');
  const [rosterStatus, setRosterStatus] = useState('Active');
  const [rosterMeta, setRosterMeta] = useState({ totalCount: 0, page: 1, pageSize: 50, totalPages: 1 });
  const [tab,      setTab]      = useState('students'); // 'students' | 'teams'

  // Selected students for team generation
  const [selected, setSelected] = useState([]);
  const [selectedStudentSnapshots, setSelectedStudentSnapshots] = useState([]);

  // Modals & Actions
  const [showImport, setShowImport] = useState(false);
  const [showTeamManagement, setShowTeamManagement] = useState(false);
  const [showStudentAssignment, setShowStudentAssignment] = useState(false);
  const [assignmentMode, setAssignmentMode] = useState<StudentAssignmentMode>('CLASS');
  const [assignmentInitialIds, setAssignmentInitialIds] = useState([]);
  const [assignmentCandidates, setAssignmentCandidates] = useState([]);
  const [assignmentCandidatesLoading, setAssignmentCandidatesLoading] = useState(false);
  const [teamToEdit, setTeamToEdit] = useState(null);
  const [showAddStudent, setShowAddStudent] = useState(false);
  const [showEditSchedule, setShowEditSchedule] = useState(false);
  const [showAssignLecturer, setShowAssignLecturer] = useState(false);
  const [showAssignMentors, setShowAssignMentors] = useState(false);
  const [showVerify, setShowVerify] = useState(false);
  const [showSemesterGroupImport, setShowSemesterGroupImport] = useState(false);
  const [reviewTeam, setReviewTeam] = useState(null);
  const [teamToDelete, setTeamToDelete] = useState(null);
  const [directionTeam, setDirectionTeam] = useState(null);
  const [studentToDelete, setStudentToDelete] = useState(null);
  const [studentToReEnroll, setStudentToReEnroll] = useState(null);
  const [backfilling, setBackfilling] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [togglingLock, setTogglingLock] = useState(false);
  const [synchronizingMajors, setSynchronizingMajors] = useState(false);
  const [removingStudent, setRemovingStudent] = useState(false);
  const [showDropAllStudents, setShowDropAllStudents] = useState(false);
  const [droppingAllStudents, setDroppingAllStudents] = useState(false);
  const [reEnrollingStudent, setReEnrollingStudent] = useState(false);
  const [showDeleteClass, setShowDeleteClass] = useState(false);
  const [deletingClass, setDeletingClass] = useState(false);
  const [deletingTeam, setDeletingTeam] = useState(false);
  const [lifecycleReason, setLifecycleReason] = useState('');
  const [showCompletion, setShowCompletion] = useState(false);
  const [completionReason, setCompletionReason] = useState('');
  const [completionPreview, setCompletionPreview] = useState<ClassCompletionPreview | null>(null);
  const [completionLoading, setCompletionLoading] = useState(false);
  const [showActionsMenu, setShowActionsMenu] = useState(false);
  const lastAutoLoadedClassIdentifierRef = useRef<string | undefined>(undefined);
  const currentClassRef = useRef(null);
  const teamProposalsRef = useRef([]);
  const rosterRequestRef = useRef<{ controller: AbortController; sequence: number } | null>(null);

  useEffect(() => {
    currentClassRef.current = cls;
  }, [cls]);

  useEffect(() => {
    teamProposalsRef.current = teamProposals;
  }, [teamProposals]);

  const handleRosterQueryChange = useCallback((next) => {
    if (Object.prototype.hasOwnProperty.call(next, 'search')) setRosterSearch(next.search);
    if (Object.prototype.hasOwnProperty.call(next, 'majorCode')) setRosterMajor(next.majorCode);
    if (Object.prototype.hasOwnProperty.call(next, 'status')) setRosterStatus(next.status);
    if (Object.prototype.hasOwnProperty.call(next, 'page')) setRosterPage(next.page);
    if (!Object.prototype.hasOwnProperty.call(next, 'page')) setRosterPage(1);
  }, []);

  // `background` refreshes in place: swapping the page for a skeleton would unmount open modals.
  const fetchData = useCallback(async (options?: { background?: boolean; rosterOnly?: boolean }) => {
    if (!id || id === 'undefined') {
      toast.error(tr('classDetail.invalidClassIdentifier'));
      setLoading(false);
      return null;
    }

    if (options?.rosterOnly) {
      const currentClass = currentClassRef.current;
      const currentClassId = String(currentClass?.id || currentClass?._id || '');
      if (!currentClassId) return null;

      rosterRequestRef.current?.controller.abort();
      const controller = new AbortController();
      const sequence = (rosterRequestRef.current?.sequence || 0) + 1;
      rosterRequestRef.current = { controller, sequence };
      setRosterLoadError('');
      setRosterRefreshing(true);

      try {
        const response = await classApi.getStudents(currentClassId, {
          page: rosterPage,
          pageSize: rosterPageSize,
          search: rosterSearch || undefined,
          majorCode: rosterMajor || undefined,
          status: rosterStatus || undefined,
        }, controller.signal);
        if (controller.signal.aborted || rosterRequestRef.current?.sequence !== sequence) return null;

        const data = unwrapApiData(response);
        const rawStudents = data.items || data.students || data.data || (Array.isArray(data) ? data : []);
        setRosterMeta({
          totalCount: data.totalCount ?? rawStudents.length,
          page: data.page ?? rosterPage,
          pageSize: data.pageSize ?? rosterPageSize,
          totalPages: Math.max(1, data.totalPages ?? 1),
        });
        setStudents(mapRosterStudents(rawStudents, currentClassId, teamProposalsRef.current));
      } catch (error) {
        if (!controller.signal.aborted) {
          setRosterLoadError(parseApiError(error, tr('classDetail.failedToLoadTheClassRoster')).message);
        }
      } finally {
        // A superseded request must not clear the indicator of the one that replaced it.
        if (rosterRequestRef.current?.sequence === sequence) setRosterRefreshing(false);
      }
      return null;
    }

    rosterRequestRef.current?.controller.abort();
    if (options?.background !== true) setLoading(true);
    setRosterLoadError('');

    try {
      const classRes = await classApi.getById(id);
      const classData = unwrapApiData(classRes);
      if (!classData) {
        toast.error(tr('classDetail.failedToLoadClass'));
        return null;
      }

      const rawClass = classData.class || classData;
      const classViewModel = toClassViewModel(rawClass);
      const currentClassId = String(classViewModel.id || classViewModel._id || rawClass.id || rawClass._id || '');
      const canonicalSlug = String(classViewModel.slug || rawClass.slug || '').trim();

      if (canonicalSlug && id !== canonicalSlug) {
        navigate(`/classes/${canonicalSlug}`, { replace: true });
      }

      const normalizedClass = {
        ...classViewModel,
        _id: classViewModel._id || currentClassId,
        schedule: classViewModel.schedules,
        isMajorLocked: rawClass.isEnrollmentMajorLocked ?? rawClass.isMajorLocked ?? false,
      };
      setCls(normalizedClass);

      const usesCompletedRoster = normalizedClass.status === 'Completed' ||
        (normalizedClass.status === 'Archived' && normalizedClass.statusBeforeArchive === 'Completed');
      if (usesCompletedRoster && rosterStatus !== 'Completed') {
        setRosterStatus('Completed');
      }

      const studentRes = await Promise.resolve(classApi.getStudents(currentClassId, {
        page: rosterPage,
        pageSize: rosterPageSize,
        search: rosterSearch || undefined,
        majorCode: rosterMajor || undefined,
        status: rosterStatus || undefined,
      })).then(
        value => ({ status: 'fulfilled' as const, value }),
        reason => ({ status: 'rejected' as const, reason }),
      );

      let rawStudents = [];
      if (studentRes.status === 'fulfilled') {
        const sData = unwrapApiData(studentRes.value);
        rawStudents = sData.items || sData.students || sData.data || (Array.isArray(sData) ? sData : []);
        setRosterMeta({
          totalCount: sData.totalCount ?? rawStudents.length,
          page: sData.page ?? rosterPage,
          pageSize: sData.pageSize ?? rosterPageSize,
          totalPages: Math.max(1, sData.totalPages ?? 1),
        });
      } else if (rawClass.students) {
        rawStudents = rawClass.students;
      } else {
        setRosterLoadError(parseApiError(studentRes.reason, tr('classDetail.failedToLoadTheClassRoster')).message);
      }

      let rawTeams = [];
      let rawProposals = [];
      if (classFeatureFlags.teamManagement) {
        try {
          const [teamRes, proposalRes] = await Promise.all([
            classApi.getTeams(currentClassId),
            classApi.getTeamProposals(currentClassId),
          ]);
          const tData = unwrapApiData(teamRes);
          const pData = unwrapApiData(proposalRes);
          rawTeams = Array.isArray(tData) ? tData : [];
          rawProposals = Array.isArray(pData) ? pData : [];
        } catch {
          // Class and roster remain usable if team data cannot be loaded.
        }
      }

      // Advisory check of the 1-1 Group/Project rule; the class stays usable if it cannot be loaded.
      let nextGroupProjectWarnings: GroupProjectWarning[] = [];
      try {
        const consistency = unwrapApiData<GroupProjectConsistency>(await classApi.getGroupProjectConsistency(currentClassId));
        nextGroupProjectWarnings = Array.isArray(consistency?.warnings) ? consistency.warnings : [];
      } catch {
        // Only staff who manage the class can run this check.
      }

      const normalizedTeams = rawTeams.map(normalizeManagedTeam);
      const normalizedProposals = rawProposals.map(normalizeTeamProposal);
      setStudents(mapRosterStudents(rawStudents, currentClassId, normalizedProposals));
      setTeams(normalizedTeams);
      setTeamProposals(normalizedProposals);
      setGroupProjectWarnings(nextGroupProjectWarnings);

      return classData;
    } catch (err) {
      toast.error(err?.message || tr('classDetail.failedToLoadClass'));
      return null;
    } finally {
      setLoading(false);
    }
  }, [id, navigate, rosterMajor, rosterPage, rosterPageSize, rosterSearch, rosterStatus]);

  useEffect(() => {
    const background = lastAutoLoadedClassIdentifierRef.current === id;
    lastAutoLoadedClassIdentifierRef.current = id;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchData({ background, rosterOnly: background });
  }, [fetchData, id]);

  useEffect(() => () => rosterRequestRef.current?.controller.abort(), []);

  // Refresh only when the server confirms this class changed, or after reconnecting.
  // fetchData changes whenever the roster query changes; subscribing through a ref keeps the
  // subscription stable so typing in the search box never re-triggers the "connected" refresh.
  const fetchDataRef = useRef(fetchData);
  useEffect(() => {
    fetchDataRef.current = fetchData;
  }, [fetchData]);

  const currentClassId = String(cls?.id || cls?._id || '');
  useEffect(() => subscribeProjectDirectionRealtime((event) => {
    if (currentClassId && (event.eventType === 'ClassMajorUpdated' || event.eventType === 'ClassMajorsChanged'
      || event.eventType === 'TeamProposalReviewed'
      || event.eventType === 'TeamCreated')
      && String(event.classId) === currentClassId) {
      void fetchDataRef.current({ background: true });
    }
  }, (reconnected) => {
    if (reconnected) void fetchDataRef.current({ background: true });
  }), [currentClassId]);

  useEffect(() => {
    setSelectedStudentSnapshots((current) => {
      const snapshots = new Map(current.map((student) => [student._id, student]));
      students.forEach((student) => {
        if (selected.includes(student._id)) {
          snapshots.set(student._id, student);
        }
      });

      return selected
        .map((studentId) => snapshots.get(studentId))
        .filter(Boolean);
    });
  }, [selected, students]);

  const handleTeamCreated = async () => {
    setSelected([]);
    await fetchData();
  };

  const startInlineTeamCreation = () => {
    setTab('students');
    toast(tr('classDetail.select46StudentsInThe'));
  };

  const openEditTeam = (team) => {
    setTeamToEdit(team);
    setShowTeamManagement(true);
  };

  const closeTeamManagement = () => {
    setShowTeamManagement(false);
    setTeamToEdit(null);
  };

  const handleTeamSaved = () => {
    setSelected([]);
    closeTeamManagement();
    void fetchData();
  };

  const openStudentAssignment = async (mode: StudentAssignmentMode = 'CLASS', initialStudentIds = []) => {
    setAssignmentMode(mode);
    setAssignmentInitialIds(initialStudentIds);
    setShowStudentAssignment(true);
    setAssignmentCandidatesLoading(true);

    const classCandidates = normalizeClassStudents(students, loadedClassId);
    setAssignmentCandidates(classCandidates);
    try {
      const response = await userApi.getAll({ role: 'STUDENT', status: 'APPROVED', page: 1, limit: 200 });
      const data = unwrapApiData(response);
      const records = Array.isArray(data?.users) ? data.users : Array.isArray(data) ? data : [];
      const directoryCandidates = records.map(directoryRecordToStudent).filter(Boolean);
      setAssignmentCandidates(mergeAssignmentCandidates(classCandidates, directoryCandidates));
    } catch (error) {
      toast.error(parseApiError(error, tr('classDetail.unableToLoadTheStudentDirectory')).message);
    } finally {
      setAssignmentCandidatesLoading(false);
    }
  };

  const handleStudentAssignment = async (result) => {
    if (result.mode === 'CLASS') {
      await classApi.assignStudents(loadedClassId, { studentIds: result.assignedStudentIds });
    } else {
      await classApi.assignStudentsToTeam(loadedClassId, result.teamId, { studentIds: result.assignedStudentIds });
    }
    setShowStudentAssignment(false);
    setAssignmentInitialIds([]);
    await fetchData();
  };

  const confirmDeleteTeam = async () => {
    if (!teamToDelete?._id) return;
    setDeletingTeam(true);
    try {
      await teamApi.deleteTeam(teamToDelete._id);
      toast.success(tr('classDetail.teamPermanentlyDeletedAndMembersWere'));
      setTeamToDelete(null);
      await fetchData();
    } catch (error) {
      toast.error(parseApiError(error, tr('classDetail.failedToDeleteTheTeam')).message);
    } finally {
      setDeletingTeam(false);
    }
  };

  const handleBackfillChats = async () => {
    setBackfilling(true);
    try {
      const res: any = await classApi.repairChatMemberships(loadedClassId);
      const summary = res?.data || res;
      toast.success(
        tr('classDetail.repairCompleteGroupsCreatedMembersAdded', { v1: summary.groupsCreated || 0, v2: summary.membershipsAdded || 0, v3: summary.membershipsEnded || 0 })
      );
      await fetchData();
    } catch (e) {
      toast.error(parseApiError(e, tr('classDetail.failedToRepairChatMemberships')).message);
    } finally {
      setBackfilling(false);
    }
  };

  const handleToggleMajorLock = async () => {
    setTogglingLock(true);
    try {
      const res: any = cls.isMajorLocked
        ? await classApi.unlockMajors(loadedClassId)
        : await classApi.lockMajors(loadedClassId);
      setCls(prev => ({ ...prev, isMajorLocked: res.data.isLocked }));
      toast.success(res.message || tr('classDetail.majorUpdateLockStatusChangedSuccessfully'));
    } catch (err) {
      toast.error(parseApiError(err, tr('classDetail.failedToChangeTheMajorUpdate')).message);
    } finally {
      setTogglingLock(false);
    }
  };

  const handleSynchronizeMajors = async () => {
    const mismatchCount = safeStudents.filter(student => student.hasMajorMismatch).length;
    if (mismatchCount === 0 || !await confirmAction({
      description: tr('classDetail.synchronizeRegisteredMajorsConfirm', { count: mismatchCount }), variant: 'primary',
    })) return;

    setSynchronizingMajors(true);
    try {
      const response: any = await classApi.synchronizeProfileMajors(loadedClassId);
      const result = unwrapApiData(response);
      toast.success(tr('classDetail.synchronizedRegisteredMajors', { count: result.synchronizedCount ?? 0 }));
      await fetchData();
    } catch (error) {
      toast.error(parseApiError(error, tr('classDetail.failedToSynchronizeRegisteredMajors')).message);
    } finally {
      setSynchronizingMajors(false);
    }
  };

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      const response = await classApi.exportClassExcel(loadedClassId, {
        scope: rosterStatus === 'Active' ? 'Active' : 'History',
        search: rosterSearch || undefined,
        majorCode: rosterMajor || undefined,
        status: (rosterStatus || '') as '' | 'Active' | 'Dropped' | 'Completed',
      });
      const blob = new Blob([response.data || response], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${cls.classCode || 'students'}_students.xlsx`;
      link.click();
      window.URL.revokeObjectURL(url);
      toast.success(tr('classDetail.exportSuccessful'));
    } catch (e) {
      toast.error(parseApiError(e, tr('classDetail.failedToExportStudents')).message);
    } finally {
      setExporting(false);
    }
  };

  const handleRemoveStudent = (student) => {
    setStudentToDelete(student);
  };
  const confirmRemoveStudent = async () => {
    if (!studentToDelete?._id) return;
    setRemovingStudent(true);
    try {
      await classApi.dropStudent(loadedClassId, studentToDelete._id);
      toast.success(tr('classDetail.enrollmentDroppedSuccessfully'));
      setStudentToDelete(null);
      await fetchData();
    } catch (err) {
      toast.error(parseApiError(err, tr('classDetail.failedToDropEnrollment')).message);
    } finally {
      setRemovingStudent(false);
    }
  };

  const confirmDropAllStudents = async () => {
    setDroppingAllStudents(true);
    try {
      const response = await classApi.dropAllStudents(loadedClassId);
      const result = unwrapApiData<{ droppedCount?: number }>(response);
      const droppedCount = result?.droppedCount ?? 0;
      toast.success(droppedCount === 0
        ? tr('classDetail.thereAreNoActiveStudentEnrollments')
        : tr('classDetail.removedStudentEnrollments', { count: droppedCount }));
      setShowDropAllStudents(false);
      setSelected([]);
      setSelectedStudentSnapshots([]);
      setRosterPage(1);
      await fetchData();
    } catch (err) {
      toast.error(parseApiError(err, tr('classDetail.failedToRemoveAllStudentsFrom')).message);
    } finally {
      setDroppingAllStudents(false);
    }
  };

  const confirmDeleteClass = async () => {
    setDeletingClass(true);
    try {
      const isCurrentlyArchived = cls.status === 'Archived';
      if (isCurrentlyArchived) {
        await classApi.restore(loadedClassId, { rowVersion: cls.rowVersion, reason: lifecycleReason.trim() });
        toast.success(tr('classDetail.classRestoredSuccessfully'));
        await fetchData();
      } else {
        await classApi.archive(loadedClassId, { rowVersion: cls.rowVersion, reason: lifecycleReason.trim() });
        toast.success(tr('classDetail.classArchivedSuccessfully'));
        const targetRoute = user?.role === 'LECTURER' ? '/lecturer/classes' : '/admin/classes';
        navigate(targetRoute);
      }
    } catch (err) {
      toast.error(parseApiError(err, tr('classDetail.failedToChangeClassLifecycle')).message);
    } finally {
      setDeletingClass(false);
      setShowDeleteClass(false);
      setLifecycleReason('');
    }
  };

  const openCompletionDialog = async () => {
    setCompletionLoading(true);
    try {
      if (cls.status === 'Completed') {
        setCompletionPreview(null);
        setShowCompletion(true);
        return;
      }
      const response = await classApi.getCompletionPreview(loadedClassId);
      setCompletionPreview(unwrapApiData(response));
      setShowCompletion(true);
    } catch (err) {
      toast.error(parseApiError(err, tr('classDetail.failedToPreviewClassCompletion')).message);
    } finally {
      setCompletionLoading(false);
    }
  };

  const confirmCompletion = async () => {
    setCompletionLoading(true);
    try {
      const payload = {
        rowVersion: cls.status === 'Completed'
          ? cls.rowVersion
          : completionPreview?.rowVersion ?? cls.rowVersion,
        reason: completionReason.trim(),
      };
      if (cls.status === 'Completed') {
        await classApi.reopen(loadedClassId, payload);
        toast.success(tr('classDetail.classReopenedSuccessfully'));
      } else {
        await classApi.complete(loadedClassId, payload);
        toast.success(tr('classDetail.classCompletedSuccessfully'));
        setRosterStatus('Completed');
      }
      setShowCompletion(false);
      setCompletionReason('');
      setCompletionPreview(null);
      await fetchData();
    } catch (err) {
      toast.error(parseApiError(err, tr('classDetail.failedToChangeClassCompletionStatus')).message);
    } finally {
      setCompletionLoading(false);
    }
  };

  if (loading) return <LoadingSkeleton />;
  if (!cls)    return <div className="text-center py-20 text-slate-400">{tr('classDetail.classNotFound')}</div>;

  const safeStudents = Array.isArray(students) ? students : [];
  const safeTeams    = Array.isArray(teams) ? teams : [];
  const displayedTeams = mergeTeamsWithLinkedProposals(safeTeams, teamProposals);
  const selectedTeamStudents = selected
    .map(studentId => safeStudents.find(student => student._id === studentId)
      || selectedStudentSnapshots.find(student => student._id === studentId))
    .filter(Boolean);
  const unassignedCount = safeStudents.filter(s => !s.teamId).length;
  
  const isAdmin = hasClassRole(user, 'ADMIN');
  const canManageClass = canManageClassPermission(user, cls);
  const canDissolveTeam = canManageClass && !isAdmin && hasClassRole(user, 'LECTURER');
  const isReadOnly = isClassReadOnly(cls.status);
  const isArchived = isArchivedClass(cls.status);
  const isCompleted = cls.status === 'Completed';

  const canSelectTeamMembers =
    !isReadOnly && (canManageClass || hasClassRole(user, 'STUDENT'));
  const lifecyclePresentation = getClassLifecyclePresentation(cls.status);
  const loadedClassId = cls?._id || cls?.id || id;

  const getUniqueMentors = () => {
    const teamMentors = safeTeams
      .flatMap(team => Array.isArray(team.currentMentorAssignments)
        ? team.currentMentorAssignments.map(assignment => assignment.mentor)
        : team.currentMentorAssignment?.mentor ? [team.currentMentorAssignment.mentor] : [])
      .filter(Boolean)
      .map(mentor => ({ _id: mentor.mentorProfileId, name: mentor.fullName, email: mentor.email }));
    const seen = new Set();
    const unique = [];

    const addMentor = (m) => {
      const id = m?._id?.toString() || m?.toString();
      if (id && !seen.has(id)) {
        seen.add(id);
        const mObj = typeof m === 'object' ? m : { _id: m, name: 'Unknown' };
        unique.push(mObj);
      }
    };

    teamMentors.forEach(addMentor);
    // A class that ended has no active assignments any more; the class itself still reports who mentored it.
    if (unique.length === 0 && Array.isArray(cls?.mentors)) {
      cls.mentors.forEach(mentor => addMentor({ _id: mentor.mentorProfileId, name: mentor.fullName, email: mentor.email }));
    }
    return unique;
  };

  const activeMentors = getUniqueMentors();
  const schedules = Array.isArray(cls.schedule) ? cls.schedule : (cls.schedule ? [cls.schedule] : []);
  const primarySchedule = schedules[0];
  const scheduleDayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const showDevelopmentControls = classFeatureFlags.showDevelopmentControls;
  const isFeatureVisible = (enabled) => enabled || showDevelopmentControls;
  const runFeatureAction = (enabled, featureName, action) => {
    if (!enabled) {
      toast(tr('classDetail.isVisibleForLocalDevelopmentBut', { featureName }));
      return;
    }

    action();
  };

  const confirmReEnrollStudent = async () => {
    if (!studentToReEnroll?._id) return;
    setReEnrollingStudent(true);
    try {
      await classApi.reEnrollStudent(loadedClassId, studentToReEnroll._id);
      toast.success(tr('classDetail.studentReEnrolledSuccessfully'));
      setStudentToReEnroll(null);
      await fetchData();
    } catch (error) {
      toast.error(parseApiError(error, tr('classDetail.failedToReEnrollStudent')).message);
    } finally {
      setReEnrollingStudent(false);
    }
  };
  const teamControlsVisible = isFeatureVisible(classFeatureFlags.teamManagement);

  return (
    <div className="space-y-5">
      {/* ── Class heading + compact actions ── */}
      <section className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(-1)}
              aria-label={tr('classDetail.goBack')}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 shadow-xs transition-all hover:border-slate-300 hover:bg-slate-50 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25 cursor-pointer"
            >
              <ArrowLeft className="h-4.5 w-4.5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-heading sm:text-display text-secondary tracking-tight">{cls.classCode}</h1>
              <p className="mt-0.5 truncate text-xs font-medium text-slate-500 sm:text-sm">
                {cls.subjectCode || '—'} · {cls.semester || '—'} {cls.year || ''}
              </p>
            </div>
          </div>

          {canManageClass && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowActionsMenu(prev => !prev)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs transition-all hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25 cursor-pointer"
                aria-expanded={showActionsMenu}
                aria-label={tr('classDetail.toggleClassActionMenu')}
              >
                <MoreHorizontal className="h-4 w-4 text-slate-500" />
                <span>{tr('classDetail.actions')}</span>
                <ChevronDown className={`h-3.5 w-3.5 text-slate-400 transition-transform duration-200 ${showActionsMenu ? 'rotate-180' : ''}`} />
              </button>
            </div>
          )}
        </div>

        {canManageClass && showActionsMenu && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 transition-all">
            {/* {isFeatureVisible(classFeatureFlags.chatBackfill) && (
              <ClassActionButton
                icon={MessagesSquare}
                loading={backfilling}
                onClick={() => runFeatureAction(classFeatureFlags.chatBackfill, 'Chat membership repair', handleBackfillChats)}
                disabled={backfilling}
              >
                {backfilling ? 'Repairing...' : 'Repair Chats'}
              </ClassActionButton>
            )} */}

            {/* Roster */}
            <div role="group" aria-label={tr('classDetail.rosterActions')} className="flex flex-wrap items-center gap-1.5 empty:hidden">
              {!isReadOnly && (isAdmin || classFeatureFlags.lecturerStudentImport) && (
                <ClassActionButton icon={Upload} tone="primary" onClick={() => setShowImport(true)}>
                  {tr('classDetail.importStudents')}
                </ClassActionButton>
              )}

              {!isReadOnly && (
                <ClassActionButton icon={UserPlus} tone="primary" onClick={() => setShowAddStudent(true)}>
                  {tr('addStudentModal.addStudent2')}
                </ClassActionButton>
              )}

              {/* <ClassActionButton icon={UserRoundCheck} tone="secondary" onClick={() => openStudentAssignment('CLASS')}>
                Assign students
              </ClassActionButton> */}

              {!isReadOnly && (
                <ClassActionButton
                  icon={Upload}
                  tone="secondary"
                  onClick={() => {
                    setShowActionsMenu(false);
                    setShowSemesterGroupImport(true);
                  }}
                >
                  {tr('importSemesterGroupsModal.importSemesterGroups')}
                </ClassActionButton>
              )}

              <ClassActionButton icon={Download} loading={exporting} onClick={handleExportExcel} disabled={exporting}>
                {tr('classDetail.exportClassData')}
              </ClassActionButton>
            </div>

            {/* Majors */}
            <div role="group" aria-label={tr('classDetail.majorActions')} className="flex flex-wrap items-center gap-1.5 border-slate-200 empty:hidden sm:border-l sm:pl-2">
              {!isReadOnly && isFeatureVisible(classFeatureFlags.majorVerification) && (
                <ClassActionButton
                  id="btn-verify-majors"
                  icon={ShieldCheck}
                  tone="indigo"
                  onClick={() => runFeatureAction(classFeatureFlags.majorVerification, 'Major verification', () => setShowVerify(true))}
                >
                  {tr('classDetail.verifySyncMajors')}
                </ClassActionButton>
              )}

              {!isReadOnly && (
                <ClassActionButton
                  icon={cls.isMajorLocked ? Lock : Unlock}
                  tone={cls.isMajorLocked ? 'danger' : 'success'}
                  loading={togglingLock}
                  onClick={() => runFeatureAction(classFeatureFlags.majorVerification, 'Major locking', handleToggleMajorLock)}
                  disabled={togglingLock}
                >
                  {cls.isMajorLocked ? tr('classDetail.unlockMajorUpdates') : tr('classDetail.lockMajorUpdates')}
                </ClassActionButton>
              )}
            </div>

            {/* Class lifecycle */}
            <div role="group" aria-label={tr('classDetail.classLifecycleActions')} className="flex flex-wrap items-center gap-1.5 border-slate-200 empty:hidden sm:border-l sm:pl-2">
              {((cls.status === 'Active') || (isCompleted && isAdmin)) && (
                <ClassActionButton
                  icon={isCompleted ? Play : CircleCheck}
                  tone={isCompleted ? 'primary' : 'success'}
                  loading={completionLoading}
                  onClick={openCompletionDialog}
                  disabled={completionLoading}
                >
                  {isCompleted ? tr('classDetail.reopenClass') : tr('classDetail.completeClass')}
                </ClassActionButton>
              )}

              {isFeatureVisible(classFeatureFlags.lifecycle) && (
                <ClassActionButton
                  icon={isArchived ? RotateCcw : Archive}
                  tone={isArchived ? 'success' : 'danger'}
                  onClick={() => runFeatureAction(classFeatureFlags.lifecycle, 'Class lifecycle management', () => setShowDeleteClass(true))}
                >
                  {lifecyclePresentation.label}
                </ClassActionButton>
              )}
            </div>

            {/* Destructive */}
            <div role="group" aria-label={tr('classDetail.destructiveActions')} className="flex flex-wrap items-center gap-1.5 border-slate-200 empty:hidden sm:border-l sm:pl-2">
              {!isReadOnly && (
                <ClassActionButton
                  icon={Trash2}
                  tone="danger"
                  onClick={() => {
                    setShowActionsMenu(false);
                    setShowDropAllStudents(true);
                  }}
                >
                  {tr('classDetail.removeAllStudents')}
                </ClassActionButton>
              )}
            </div>
          </div>
        )}
      </section>

      {isReadOnly && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">{tr(isArchived ? 'classDetail.archivedClassReadOnly' : 'classDetail.completedClassReadOnly')}</p>
            <p className="mt-0.5 text-xs text-amber-700">
              {isArchived
                ? tr('classDetail.rosterTeamsChatMembershipAndHistory')
                : tr('classDetail.academicDataAndHistoryAreRetained')}
            </p>
            {cls.completedAtUtc && (
              <p className="mt-2 text-xs text-amber-800">
                <span className="font-semibold">{tr('classDetail.completed')}</span>{' '}
                {fmtDateTime(cls.completedAtUtc)}
                {cls.completionReason ? ` — ${cls.completionReason}` : ''}
              </p>
            )}
          </div>
        </div>
      )}

      {canManageClass && !isReadOnly && cls.isMajorLocked && (
        <div role="status" data-testid="major-lock-banner" className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-3 text-sm text-blue-800">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">{tr('classDetail.majorUpdatesAreLocked')}</p>
            <p className="mt-0.5 text-xs text-blue-700">
              {tr('classDetail.studentsCanNoLongerChangeTheir')}
            </p>
          </div>
        </div>
      )}

      {/* ── Info Cards Grid ── */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {/* Lecturer Card */}
        <div className="group relative flex min-h-20 items-center justify-between gap-2.5 rounded-xl border border-slate-200/70 bg-white p-3.5 shadow-xs transition-all hover:border-slate-300 hover:shadow-sm">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-100">
              <GraduationCap className="h-4.5 w-4.5 text-primary" />
            </div>
            <div className="min-w-0">
            </div>
            <div className="min-w-0">
              <p className="text-overline text-slate-400 uppercase font-semibold tracking-wider">{tr('classDetail.lecturer')}</p>
              <p className="font-semibold text-slate-800 text-sm truncate">{cls.lectureId?.name || <span className="text-amber-500">{tr('mentorTeamsBoard.notAssigned')}</span>}</p>
              {cls.lectureId?.email && <p className="text-caption text-slate-400 truncate">{cls.lectureId.email}</p>}
            </div>
          </div>
          {!isReadOnly && user?.role === 'ADMIN' && (
            <button
              onClick={() => setShowAssignLecturer(true)}
              className="shrink-0 cursor-pointer rounded-md border border-primary-100 bg-primary-50 px-2 py-1 text-caption font-semibold text-primary-700 transition-colors hover:border-primary-200 hover:bg-primary-100"
            >
              {tr('common:actions.edit')}
            </button>
          )}
        </div>

        {/* Schedule Card */}
        <div className="group relative flex min-h-20 items-center justify-between gap-2.5 rounded-xl border border-slate-200/70 bg-white p-3.5 shadow-xs transition-all hover:border-slate-300 hover:shadow-sm">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-secondary-100">
              <Calendar className="h-4.5 w-4.5 text-secondary" />
            </div>
            <div className="min-w-0">
              <p className="text-overline text-slate-400 uppercase font-semibold tracking-wider">{tr('classDetail.schedule')}</p>
              {primarySchedule ? (
                <div className="space-y-0.5">
                  {schedules.slice(0, 3).map((schedule, index) => {
                    const day = schedule.dayOfWeek ?? schedule.DayOfWeek;
                    const slot = schedule.slotNumber ?? schedule.SlotNumber ?? schedule.slot;
                    const room = schedule.room ?? schedule.Room ?? cls.room;
                    return <p key={`${day}-${slot}-${index}`} className="truncate text-xs font-semibold text-slate-700">{tr('classDetail.scheduleLine', { day: typeof day === 'number' ? scheduleDayNames[day] : day, slot, room: room || tr('classDetail.tbd') })}</p>;
                  })}
                  {schedules.length > 3 && <p className="text-caption font-medium text-primary-700">{tr('classDetail.moreSessions', { v1: schedules.length - 3 })}</p>}
                </div>
              ) : (
                <p className="font-semibold text-slate-800 text-sm truncate">{tr('classDetail.tbd')}</p>
              )}
            </div>
          </div>
          {!isReadOnly && canManageClass && (
            <button
              onClick={() => setShowEditSchedule(true)}
              className="shrink-0 cursor-pointer rounded-md border border-primary-100 bg-primary-50 px-2 py-1 text-caption font-semibold text-primary-700 transition-colors hover:border-primary-200 hover:bg-primary-100"
            >
              {tr('common:actions.edit')}
            </button>
          )}
        </div>

        {/* Mentors Card */}
        <div className="group relative flex min-h-20 items-center justify-between gap-2.5 rounded-xl border border-slate-200/70 bg-white p-3.5 shadow-xs transition-all hover:border-slate-300 hover:shadow-sm">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100">
              <Users className="h-4.5 w-4.5 text-amber-500" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-overline text-slate-400 uppercase font-semibold tracking-wider">{tr('classDetail.mentors')}</p>
              {activeMentors.length > 0 ? (
                <>
                  <p className="font-semibold text-slate-800 text-sm truncate">
                    {activeMentors.map(m => m.name || 'Unknown').join(', ')}
                  </p>
                  <p className="text-caption text-slate-400">{tr('classDetail.assigned', { length: activeMentors.length })}</p>
                </>
              ) : (
                <p className="text-xs text-slate-400">{tr('classDetail.noMentorsAssigned')}</p>
              )}
            </div>
          </div>
          {!isReadOnly && isFeatureVisible(classFeatureFlags.mentorAssignment) && canManageClass && (
            <button
              onClick={() => runFeatureAction(classFeatureFlags.mentorAssignment, 'Mentor assignment', () => setShowAssignMentors(true))}
              className="shrink-0 cursor-pointer rounded-md border border-primary-100 bg-primary-50 px-2 py-1 text-caption font-semibold text-primary-700 transition-colors hover:border-primary-200 hover:bg-primary-100"
            >
              {tr('classDetail.manage')}
            </button>
          )}
        </div>

        {/* Students Card */}
        <div className="flex min-h-20 items-center gap-2.5 rounded-xl border border-slate-200/70 bg-white p-3.5 shadow-xs transition-all hover:border-slate-300 hover:shadow-sm">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-secondary-100">
            <Users className="h-4.5 w-4.5 text-secondary" />
          </div>
          <div>
            <p className="text-overline text-slate-400 uppercase font-semibold tracking-wider">{tr('studentAssignmentModal.students')}</p>
            <p className="mt-0.5 text-xl font-bold leading-none text-slate-900">{rosterLoadError ? '—' : (cls.studentCount ?? rosterMeta.totalCount)}</p>
            <p className="mt-1 text-caption text-slate-400">{rosterLoadError ? tr('classDetail.unableToLoadRoster') : `${unassignedCount} unassigned`}</p>
          </div>
        </div>
      </div>

      {/* ── Direct team creation for administrators and the assigned lecturer ── */}
      {teamControlsVisible && selected.length > 0 && tab === 'students' && canManageClass && (
        <div className="sticky top-20 z-20 rounded-2xl bg-white/80 shadow-xl backdrop-blur-md">
          <StudentTeamGeneratePanel
            classId={loadedClassId}
            selected={selected}
            students={selectedTeamStudents}
            onTeamCreated={handleTeamCreated}
            requireCurrentStudentMembership={false}
            creationMode="direct"
          />
        </div>
      )}

      {canManageClass && teamControlsVisible && (
        <TeamMajorWarningBanner teams={safeTeams} onViewTeams={tab === 'teams' ? undefined : () => setTab('teams')} />
      )}

      {canManageClass && <GroupProjectWarningBanner warnings={groupProjectWarnings} />}

      {/* ── Tabs ── */}
      <div className="flex w-fit gap-0.5 rounded-lg bg-slate-100 p-0.5">
        {(teamControlsVisible ? ['students', 'teams'] : ['students']).map(t => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`cursor-pointer rounded-md px-3.5 py-1.5 text-xs font-semibold capitalize transition-all ${
              tab === t ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:bg-white/60 hover:text-slate-700'
            }`}
          >
            {t === 'students' ? tr('classDetail.students', { v1: rosterLoadError ? '—' : rosterMeta.totalCount }) : tr('classDetail.teams', { length: safeTeams.length })}
          </button>
        ))}
      </div>

      {/* ── Tab Content ── */}
      <motion.div key={tab} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
        {tab === 'students' && rosterLoadError ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-center">
            <AlertTriangle className="mx-auto h-6 w-6 text-red-500" />
            <p className="mt-2 text-sm font-semibold text-red-800">{tr('classDetail.theClassRosterCouldNotBe')}</p>
            <p className="mt-1 text-sm text-red-600">{rosterLoadError}</p>
            <button
              type="button"
              onClick={() => void fetchData()}
              className="mt-3 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
            >
              {tr('assignMentorsModal.retry')}
            </button>
          </div>
        ) : tab === 'students' ? (
          <StudentTable
            students={safeStudents}
            teams={teamControlsVisible ? displayedTeams : []}
            cls={cls}
            selected={teamControlsVisible && canSelectTeamMembers ? selected : []}
            onSelectionChange={teamControlsVisible && canSelectTeamMembers ? setSelected : undefined}
            maxSelection={6}
            onRefresh={fetchData}
            onDeleteStudent={!isReadOnly && canManageClass ? handleRemoveStudent : undefined}
            onReEnrollStudent={!isReadOnly && canManageClass ? setStudentToReEnroll : undefined}
            onSynchronizeMajors={!isReadOnly && canManageClass ? handleSynchronizeMajors : undefined}
            synchronizingMajors={synchronizingMajors}
            serverQuery={{
              search: rosterSearch,
              majorCode: rosterMajor,
              status: rosterStatus,
              page: rosterMeta.page,
              pageSize: rosterMeta.pageSize,
              totalCount: rosterMeta.totalCount,
              totalPages: rosterMeta.totalPages,
            }}
            onServerQueryChange={handleRosterQueryChange}
            refreshing={rosterRefreshing}
            toolbarAction={canSelectTeamMembers && teamControlsVisible && selected.length === 0 ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={startInlineTeamCreation}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-primary-600"
                >
                  <UserPlus className="h-3.5 w-3.5" /> {tr('studentTeamGeneratePanel.createTeam')}
                </button>
                <TeamSuggestionTooltip label={tr('classDetail.viewTeamCreationGuidance')}>
                  <div className="space-y-2">
                    <p className="font-semibold text-white">
                      {tr('classDetail.studentsAreNotAssignedToA', { unassignedCount })}
                    </p>
                    <p className="text-slate-200">
                      {tr('classDetail.selectYourselfAndTheOtherMembers')}
                    </p>
                  </div>
                </TeamSuggestionTooltip>
              </div>
            ) : null}
          />
        ) : (
          <TeamList
            teams={displayedTeams}
            onReview={!isReadOnly && canManageClass ? (team) => setReviewTeam(team) : undefined}
            canDelete={!isReadOnly && canDissolveTeam}
            canManageInfo={!isReadOnly && canManageClass}
            classStudents={safeStudents}
            onCreate={!isReadOnly && canManageClass ? startInlineTeamCreation : undefined}
            onEdit={!isReadOnly && canManageClass ? (team) => !team.isProposal && runFeatureAction(classFeatureFlags.teamManagement, 'Team management', () => openEditTeam(team)) : undefined}
            onDelete={!isReadOnly && canDissolveTeam ? setTeamToDelete : undefined}
            onProjectDirection={!isReadOnly && classFeatureFlags.projectDirection ? setDirectionTeam : undefined}
          />
        )}
      </motion.div>

      {/* ── Modals ── */}
      {!isReadOnly && showImport && canManageClass && (
        <ImportStudentsModal
          classId={loadedClassId}
          onClose={() => setShowImport(false)}
          onImported={() => {
            fetchData();
          }}
        />
      )}

      {!isReadOnly && classFeatureFlags.teamManagement && showTeamManagement && teamToEdit && canManageClass && (
        <TeamManagementModal
          classInfo={{
            id: loadedClassId,
            code: cls.classCode || 'Class',
            name: cls.subjectName || cls.subjectCode || '',
          }}
          students={safeStudents}
          teams={safeTeams}
          team={teamToEdit}
          onClose={closeTeamManagement}
          onSave={handleTeamSaved}
        />
      )}

      {!isReadOnly && showStudentAssignment && canManageClass && (
        <StudentAssignmentModal
          classInfo={{
            id: loadedClassId,
            code: cls.classCode || 'Class',
            name: cls.subjectName || cls.subjectCode || '',
          }}
          students={assignmentCandidates}
          teams={safeTeams}
          initialMode={assignmentMode}
          initialStudentIds={assignmentInitialIds}
          loadingCandidates={assignmentCandidatesLoading}
          onClose={() => setShowStudentAssignment(false)}
          onSave={handleStudentAssignment}
        />
      )}

      {!isReadOnly && showEditSchedule && canManageClass && (
        <EditScheduleModal
          classId={loadedClassId}
          currentSchedule={cls.schedule}
          rowVersion={cls.rowVersion}
          onClose={() => setShowEditSchedule(false)}
          onUpdated={async () => {
            setShowEditSchedule(false);
            await fetchData();
          }}
        />
      )}

      {!isReadOnly && showAssignLecturer && user?.role === 'ADMIN' && (
        <AssignLectureModal
          classId={loadedClassId}
          semester={cls.semester}
          year={cls.year}
          currentLecture={cls.lectureId}
          rowVersion={cls.rowVersion}
          allowUnassign={cls.status === 'Draft'}
          onClose={() => setShowAssignLecturer(false)}
          onAssigned={async () => {
            setShowAssignLecturer(false);
            await fetchData();
          }}
        />
      )}

      {!isReadOnly && classFeatureFlags.mentorAssignment && showAssignMentors && canManageClass && (
        <AssignMentorsModal
          classId={loadedClassId}
          onClose={() => setShowAssignMentors(false)}
          onAssigned={async () => {
            // Refresh in the background so the dialog stays open and the admin can keep assigning teams.
            await fetchData({ background: true });
          }}
        />
      )}

      {/* ── Verify Majors Modal ── */}
      {classFeatureFlags.majorVerification && showVerify && canManageClass && (
        <VerifyMajorModal
          classId={loadedClassId}
          onClose={() => setShowVerify(false)}
          onUpdated={() => void fetchData({ background: true })}
        />
      )}

      {!isReadOnly && showSemesterGroupImport && canManageClass && (
        <ImportSemesterGroupsModal
          classId={loadedClassId}
          onClose={() => setShowSemesterGroupImport(false)}
          onImported={() => void fetchData({ background: true })}
        />
      )}

      {/* ── Add Student Modal ── */}
      {!isReadOnly && showAddStudent && canManageClass && (
        <AddStudentModal
          classId={loadedClassId}
          onClose={() => setShowAddStudent(false)}
          onAdded={() => {
            setShowAddStudent(false);
            fetchData();
          }}
        />
      )}

      {classFeatureFlags.teamManagement && reviewTeam && canManageClass && (
        <ReviewTeamProposalModal
          team={reviewTeam}
          classStudents={safeStudents}
          onClose={() => setReviewTeam(null)}
          onRefresh={handleTeamCreated}
        />
      )}

      {classFeatureFlags.projectDirection && directionTeam && (
        <ProjectDirectionModal
          team={directionTeam}
          role={user?.role}
          onClose={() => setDirectionTeam(null)}
        />
      )}

      <ConfirmDialog
        isOpen={!!teamToDelete}
        onClose={() => setTeamToDelete(null)}
        onConfirm={confirmDeleteTeam}
        isSubmitting={deletingTeam}
        title={tr('classDetail.deleteTeamTitle', { name: teamToDelete?.teamName || tr('classDetail.thisTeam') })}
        description={tr('classDetail.permanentlyDeleteThisTeamAndIts')}
        confirmText={tr('classDetail.permanentlyDissolveTeam')}
        cancelText={tr('common:actions.cancel')}
        size="lg"
        actionLayout="confirmWide"
      />

      <ConfirmDialog
        isOpen={!!studentToDelete}
        onClose={() => setStudentToDelete(null)}
        onConfirm={confirmRemoveStudent}
        isSubmitting={removingStudent}
        title={tr('classDetail.dropThisEnrollment')}
        description={
          studentToDelete
            ? tr('classDetail.willMoveToDroppedHistoryThis', { fullName: studentToDelete.fullName })
            : ''
        }
        confirmText={tr('studentTable.dropEnrollment')}
        cancelText={tr('common:actions.cancel')}
      />

      <ConfirmDialog
        isOpen={!!studentToReEnroll}
        onClose={() => setStudentToReEnroll(null)}
        onConfirm={confirmReEnrollStudent}
        isSubmitting={reEnrollingStudent}
        title={tr('classDetail.reEnrollThisStudent')}
        description={studentToReEnroll ? tr('classDetail.restoreAsAnActiveEnrollmentIn', { fullName: studentToReEnroll.fullName }) : ''}
        confirmText={tr('classDetail.reEnroll')}
        cancelText={tr('common:actions.cancel')}
      />

      <ConfirmDialog
        isOpen={showDropAllStudents}
        onClose={() => setShowDropAllStudents(false)}
        onConfirm={confirmDropAllStudents}
        isSubmitting={droppingAllStudents}
        title={tr('classDetail.removeAllStudentsFrom', { classCode: cls.classCode })}
        description={tr('classDetail.allActiveEnrollmentsWillMoveTo')}
        confirmText={tr('classDetail.removeAllStudents')}
        cancelText={tr('common:actions.cancel')}
        confirmVariant="danger"
      />

      <ConfirmDialog
        isOpen={showCompletion}
        onClose={() => { setShowCompletion(false); setCompletionReason(''); setCompletionPreview(null); }}
        onConfirm={confirmCompletion}
        isSubmitting={completionLoading}
        title={isCompleted ? tr('classDetail.reopenThisClass') : tr('classDetail.completeThisClass')}
        description={isCompleted
          ? tr('classDetail.classWillReturnToActiveCompleted', { classCode: cls.classCode })
          : completionPreview?.blockers?.length
            ? tr('classDetail.completionIsCurrentlyBlocked', { v1: completionPreview.blockers.join(' ') })
            : tr('classDetail.allActiveEnrollmentsInWillBecome', { classCode: cls.classCode, v2: completionPreview?.warnings?.length ? ` ${completionPreview.warnings.join(' ')}` : '' })}
        confirmText={isCompleted ? tr('classDetail.reopenClass2') : tr('classDetail.completeClass2')}
        confirmVariant="primary"
        reason={completionReason}
        onReasonChange={setCompletionReason}
        reasonRequired
        confirmDisabled={!isCompleted && (completionPreview?.blockers?.length ?? 0) > 0}
      />

      {classFeatureFlags.lifecycle && canManageClass && <ConfirmDialog
        isOpen={showDeleteClass}
        onClose={() => setShowDeleteClass(false)}
        onConfirm={confirmDeleteClass}
        isSubmitting={deletingClass}
        title={isArchived ? tr('classDetail.restoreThisClass') : tr('classDetail.archiveThisClass')}
        description={isArchived
          ? tr('classDetail.classWillBeValidatedAgainFor', { classCode: cls.classCode })
          : tr('classDetail.classWillBecomeReadOnlyAnd', { classCode: cls.classCode })}
        confirmText={lifecyclePresentation.confirmLabel}
        cancelText={tr('common:actions.cancel')}
        confirmVariant={isArchived ? 'primary' : 'danger'}
        reason={lifecycleReason}
        onReasonChange={setLifecycleReason}
        reasonRequired
      />}
    {confirmDialog}
    </div>
  );
}

