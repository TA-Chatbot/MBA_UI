import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import RoleRoute from '../components/RoleRoute';

// The backend enforces the same rules; this guard keeps a student from landing on a
// lecturer tool where every request would fail.
function visit(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<div>Trang chủ</div>} />
        <Route path="/login" element={<div>Đăng nhập</div>} />
        <Route path="/teacher/scenario" element={<RoleRoute roles={['teacher', 'admin']}><div>Kịch bản giảng dạy</div></RoleRoute>} />
        <Route path="/admin/agents" element={<RoleRoute roles={['admin']}><div>Quản trị tác tử</div></RoleRoute>} />
      </Routes>
    </MemoryRouter>
  );
}

function signIn(role) {
  localStorage.setItem('access_token', 'tok');
  localStorage.setItem('user_role', role);
}

describe('RoleRoute', () => {
  beforeEach(() => localStorage.clear());

  it('sends an anonymous visitor to login', () => {
    visit('/teacher/scenario');
    expect(screen.getByText('Đăng nhập')).toBeInTheDocument();
  });

  it('sends a student away from lecturer and admin pages', () => {
    signIn('user');
    visit('/teacher/scenario');
    expect(screen.getByText('Trang chủ')).toBeInTheDocument();
  });

  it('lets a teacher into lecturer tools but not into agent administration', () => {
    signIn('teacher');
    const first = visit('/teacher/scenario');
    expect(screen.getByText('Kịch bản giảng dạy')).toBeInTheDocument();
    first.unmount();
    visit('/admin/agents');
    expect(screen.getByText('Trang chủ')).toBeInTheDocument();
  });

  it('lets an admin into both', () => {
    signIn('admin');
    const first = visit('/teacher/scenario');
    expect(screen.getByText('Kịch bản giảng dạy')).toBeInTheDocument();
    first.unmount();
    visit('/admin/agents');
    expect(screen.getByText('Quản trị tác tử')).toBeInTheDocument();
  });
});
