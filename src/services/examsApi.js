import { API_ENDPOINTS } from '../config/api';
import { ACADEMIC_TERM_HEADER } from '../config/academicTerm';

export const EXAM_READ_EVENT = 'exam-notifications-change';

export async function examRequest(url, { method = 'GET', body, signal, term, download = false } = {}) {
  const headers = { Authorization: `Bearer ${localStorage.getItem('access_token')}` };
  if (term) headers[ACADEMIC_TERM_HEADER] = term;
  const multipart = body instanceof FormData;
  if (body !== undefined && !multipart) headers['Content-Type'] = 'application/json';
  const response = await fetch(url, { method, headers, signal, body: multipart ? body : JSON.stringify(body) });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    const detail = error?.detail;
    const message = typeof detail === 'string' ? detail : detail?.[0]?.msg || detail?.message;
    throw new Error([message || 'Không thể xử lý yêu cầu. Vui lòng thử lại.', ...(detail?.errors || [])].join('\n'));
  }
  if (download) return response.blob();
  return response.status === 204 ? null : response.json();
}

export const teacherExams = API_ENDPOINTS.TEACHER_EXAMS;
export const studentExams = API_ENDPOINTS.STUDENT_EXAMS;

const dateTime = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh',
});

export function examDate(value) {
  return value ? dateTime.format(new Date(value)) : '—';
}
