import { formatDateIST } from "@/lib/date-format";

export type NotificationAttendanceStatus =
  | "present"
  | "absent"
  | "late"
  | "excused";

export interface BuiltAttendanceNotification {
  type: "attendance";
  title: string;
  message: string;
  link_url: string;
  dedupe_key: string;
  metadata: {
    session_id: string;
    attendance_date: string;
    status: NotificationAttendanceStatus;
    batch_name: string | null;
  };
}

const STATUS_LABELS: Record<NotificationAttendanceStatus, string> = {
  present: "Present",
  absent: "Absent",
  late: "Late",
  excused: "Excused",
};

const STATUS_TITLES: Record<NotificationAttendanceStatus, string> = {
  present: "Attendance Marked: Present",
  absent: "Attendance Marked: Absent",
  late: "Attendance Marked: Late",
  excused: "Attendance Marked: Excused",
};

export function buildAttendanceNotification(params: {
  sessionId: string;
  attendanceDate: string;
  status: string;
  batchName?: string | null;
}): BuiltAttendanceNotification {
  const normalizedStatus: NotificationAttendanceStatus =
    params.status === "absent" ||
    params.status === "late" ||
    params.status === "excused"
      ? params.status
      : "present";

  const formattedDate = formatDateIST(params.attendanceDate);
  const label = STATUS_LABELS[normalizedStatus];
  const batchSuffix = params.batchName ? ` for ${params.batchName}` : "";

  return {
    type: "attendance",
    title: STATUS_TITLES[normalizedStatus],
    message: `You were marked ${label}${batchSuffix} on ${formattedDate}.`,
    link_url: "/student/attendance",
    dedupe_key: `att:${params.sessionId}:${normalizedStatus}`,
    metadata: {
      session_id: params.sessionId,
      attendance_date: params.attendanceDate,
      status: normalizedStatus,
      batch_name: params.batchName ?? null,
    },
  };
}
