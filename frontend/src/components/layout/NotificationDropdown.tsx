import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Check, Calendar, Award, Kanban, Brain, MessageSquare, ShieldAlert, UserCheck } from 'lucide-react';
import { getNotificationId, normalizeNotification, notificationApi } from '../../api/notificationApi';
import toast from 'react-hot-toast';
import { classApi } from '../../api/classApi';
import { toClassViewModel, unwrapApiData } from '../../utils/classMappers';
import {
  buildLecturerDirectionOverviewLink,
  getLegacyNotificationClassId,
  isProjectDirectionReviewedNotification,
  isProjectDirectionSubmittedNotification,
} from '../../utils/notificationNavigation';
import { subscribeProjectDirectionRealtime } from '../../api/projectDirectionRealtime';
import TruncatedText from '../ui/TruncatedText';
import { useTranslation } from 'react-i18next';
import { formatDate, formatTime } from '../../i18n/format';

const NotificationDropdown = () => {
  const { t } = useTranslation('nav');
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);
  const navigate = useNavigate();

  const fetchNotifications = async () => {
    try {
      const res = await notificationApi.getAll();
      const list = res.data || res || [];
      setNotifications(Array.isArray(list) ? list.map(normalizeNotification) : []);

      const countRes = await notificationApi.getUnreadCount();
      setUnreadCount(countRes.data?.count ?? countRes.count ?? 0);
    } catch (err) {
      console.error('Failed to fetch notifications:', err);
    }
  };

  useEffect(() => {
    fetchNotifications();
    const unsubscribe = subscribeProjectDirectionRealtime((event) => {
      if (event.eventType === 'ProjectDirectionNotificationReady' || event.eventType === 'TeamFormationChanged'
        || event.eventType === 'TeamCreated')
        void fetchNotifications();
    }, () => { void fetchNotifications(); });
    // Backup refresh for notification types that do not have a realtime event yet.
    const interval = setInterval(fetchNotifications, 30000);
    return () => {
      unsubscribe();
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    const clickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', clickOutside);
    }
    return () => document.removeEventListener('mousedown', clickOutside);
  }, [isOpen]);

  const handleMarkAllRead = async () => {
    try {
      await notificationApi.markAllRead();
      setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
      setUnreadCount(0);
      toast.success(t('notifications.markedAllRead'));
    } catch {
      toast.error(t('notifications.markAllReadFailed'));
    }
  };

  const handleNotificationClick = async (n) => {
    setIsOpen(false);
    const notificationId = getNotificationId(n);
    let targetLink = n.link;

    // Keep existing class-assignment notifications useful even when they were
    // created before the backend started storing the My Classes deep link.
    if (n.title === 'You have been assigned to a class') {
      targetLink = '/lecturer/classes';
    }

    // Older review notifications were saved with a My Classes link. Keep them
    // useful after the deep-link target moved to the team's workspace.
    if (isProjectDirectionReviewedNotification(n) && n.data?.teamId) {
      targetLink = `/student/workspace/${n.data.teamId}`;
    }

    if (isProjectDirectionSubmittedNotification(n) && !n.link?.startsWith('/lecturer/classes')) {
      const classId = getLegacyNotificationClassId(n);
      if (classId) {
        try {
          const response = await classApi.getById(classId);
          const classPayload = unwrapApiData(response);
          const classInfo = toClassViewModel(classPayload?.class || classPayload);
          targetLink = buildLecturerDirectionOverviewLink({
            semester: classInfo.semester,
            year: classInfo.year,
            classId: classInfo._id,
            teamId: n.data?.teamId,
          });
        } catch (error) {
          console.error('Failed to resolve project direction notification target:', error);
        }
      }
    }

    if (!n.isRead) {
      try {
        await notificationApi.markRead(notificationId);
        setNotifications(prev => prev.map(item => getNotificationId(item) === notificationId ? { ...item, isRead: true } : item));
        setUnreadCount(prev => Math.max(0, prev - 1));
      } catch (err) {
        console.error('Failed to mark notification as read:', err);
      }
    }
    if (targetLink) {
      navigate(targetLink);
    }
  };

  const getIcon = (type) => {
    switch (type) {
      case 'WORKSHOP':
      case 'SEMINAR':
      case 'MentoringSessionScheduled':
      case 'DeadlineReminder':
      case 'DEADLINE_REMINDER':
      case 'DeadlineOverdue':
      case 'DEADLINE_OVERDUE':
        return <Calendar className="w-4 h-4 text-secondary" />;
      case 'EVALUATION':
      case 'EvaluationPublished':
      case 'EVALUATION_PUBLISHED':
        return <Brain className="w-4 h-4 text-emerald-500" />;
      case 'MENTORING':
        return <Award className="w-4 h-4 text-amber-500" />;
      case 'MILESTONE':
      case 'TASK':
        return <Kanban className="w-4 h-4 text-sky-500" />;
      case 'TEAM':
      case 'CLASS':
        return <MessageSquare className="w-4 h-4 text-secondary" />;
      case 'AccountApprovalRequested':
      case 'ACCOUNT_APPROVAL_REQUESTED':
        return <UserCheck className="w-4 h-4 text-amber-500" />;
      default:
        return <ShieldAlert className="w-4 h-4 text-slate-500" />;
    }
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => {
          setIsOpen(!isOpen);
          if (!isOpen) fetchNotifications();
        }}
        className="relative w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-700 hover:bg-slate-100 transition-colors focus-visible:outline-primary-600"
        aria-label={unreadCount > 0 ? t('notifications.titleUnread', { count: unreadCount }) : t('notifications.title')}
        aria-haspopup="true"
        aria-expanded={isOpen}
      >
        <Bell className="w-[18px] h-[18px]" />
        {unreadCount > 0 && (
          <span aria-hidden="true" className="absolute top-0 right-0 min-w-[16px] h-4 px-1 rounded-full bg-primary-700 text-white font-bold text-[9px] flex items-center justify-center ring-2 ring-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-float border border-slate-200 overflow-hidden z-50 py-1 origin-top-right animate-scale-in">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-slate-50">
            <h3 className="font-semibold text-slate-800 text-sm flex items-center gap-1.5">
              <span>{t('notifications.title')}</span>
              {unreadCount > 0 && (
                <span className="bg-primary-50 text-primary-800 text-[11px] font-bold px-1.5 py-0.5 rounded-full">
                  {t('notifications.newCount', { count: unreadCount })}
                </span>
              )}
            </h3>
            {unreadCount > 0 && (
              <button
                onClick={handleMarkAllRead}
                className="text-xs font-semibold text-primary-700 hover:text-primary-800 flex items-center gap-1 transition-colors"
              >
                <Check className="w-3.5 h-3.5" /> {t('notifications.markAllRead')}
              </button>
            )}
          </div>

          {/* List */}
          <div className="max-h-[360px] overflow-y-auto divide-y divide-slate-50">
            {notifications.length === 0 ? (
              <div className="py-8 px-4 text-center text-slate-400 text-sm">
                <Bell className="w-8 h-8 mx-auto mb-2 text-slate-200" />
                {t('notifications.empty')}
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={getNotificationId(n)}
                  onClick={() => handleNotificationClick(n)}
                  className={`flex gap-3 px-4 py-3.5 hover:bg-slate-50/80 cursor-pointer transition-colors relative group ${!n.isRead ? 'bg-primary-50/20' : ''}`}
                >
                  <div className="w-8 h-8 rounded-xl bg-slate-100 flex items-center justify-center shrink-0 mt-0.5">
                    {getIcon(n.type)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className={`text-[13px] leading-snug text-slate-800 ${!n.isRead ? 'font-semibold' : 'font-medium'}`}>
                      {n.title}
                    </p>
                    <TruncatedText
                      as="p"
                      text={n.message || ''}
                      lines={2}
                      className="mt-1 text-[12px] leading-relaxed text-slate-500"
                    />
                    <span className="text-[10px] text-slate-400 font-semibold block mt-1.5">
                      {t('notifications.at', { date: formatDate(n.createdAt), time: formatTime(n.createdAt) })}
                    </span>
                  </div>
                  {!n.isRead && (
                    <span className="absolute top-4 right-4 w-2 h-2 bg-primary rounded-full" />
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default NotificationDropdown;
