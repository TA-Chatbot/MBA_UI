import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BarChart3, BookOpenCheck, ClipboardCheck, History } from 'lucide-react';
import Navbar from './Navbar';
import AdminPracticeReport from './AdminPracticeReport';
import AdminExamUsage from './AdminExamUsage';
import './AdminPracticeExams.css';

export default function AdminPracticeExams() {
  const [params] = useSearchParams();
  const tab = ['exams', 'statistics'].includes(params.get('tab')) ? params.get('tab') : 'history';
  return <div className="ape-page">
    <Navbar />
    <header className="ape-hero">
      <div className="ape-container">
        <div className="ape-heading"><span className="ape-heading-icon"><BookOpenCheck aria-hidden="true" /></span><div>
          <p className="ape-eyebrow">Quản trị học tập</p>
          <h1>Quản lý luyện tập kiểm tra</h1>
          <p>Theo dõi lịch sử luyện tập và tình hình sử dụng tính năng bài kiểm tra.</p>
        </div></div>
        <nav className="ape-tabs" aria-label="Chọn nội dung quản lý">
          <Link to="/admin/practice-exams" aria-current={tab === 'history' ? 'page' : undefined}><History aria-hidden="true" /> Lịch sử luyện tập</Link>
          <Link to="/admin/practice-exams?tab=statistics" aria-current={tab === 'statistics' ? 'page' : undefined}><BarChart3 aria-hidden="true" /> Thống kê luyện tập</Link>
          <Link to="/admin/practice-exams?tab=exams" aria-current={tab === 'exams' ? 'page' : undefined}><ClipboardCheck aria-hidden="true" /> Thống kê tính năng bài kiểm tra</Link>
        </nav>
      </div>
    </header>
    <main className="ape-container ape-content">
      <div className="ape-section-heading"><div><h2>{tab === 'exams' ? 'Thống kê tính năng bài kiểm tra' : tab === 'statistics' ? 'Thống kê luyện tập' : 'Lịch sử luyện tập'}</h2>
        <p>{tab === 'exams' ? 'Theo dõi giảng viên và sinh viên sử dụng bài kiểm tra trong học kỳ.' : tab === 'statistics' ? 'Theo dõi xu hướng và kết quả luyện tập theo môn.' : 'Theo dõi kết quả luyện tập và xem chi tiết bài làm của sinh viên.'}</p></div></div>
      {tab === 'exams' ? <AdminExamUsage /> : <AdminPracticeReport statistics={tab === 'statistics'} embedded />}
    </main>
  </div>;
}
