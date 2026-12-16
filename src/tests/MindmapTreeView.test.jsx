import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import MindmapTreeView from '../components/MindmapTreeView';

const output = {
  title: 'Marketing căn bản', central_topic: 'Marketing',
  nodes: [
    { id: 'n0', parent_id: null, level: 0, label: 'Marketing', description: 'Chủ đề trung tâm' },
    { id: 'n2', parent_id: 'n0', level: 1, label: 'Mục tiêu học tập', description: 'Nhánh mục tiêu' },
    { id: 'n1', parent_id: 'n0', level: 1, label: 'Khái niệm cần nhớ', description: 'Nhánh khái niệm' },
    { id: 'n3', parent_id: 'n1', level: 2, label: '4P', description: 'Sản phẩm, giá, phân phối, xúc tiến' },
    { id: 'x', parent_id: 'missing', level: 2, label: 'Nút lạc', description: 'Cha không tồn tại' },
  ],
};

const left = (label) => parseFloat(screen.getByRole('button', { name: label }).style.left);
const top = (label) => parseFloat(screen.getByRole('button', { name: label }).style.top);

describe('MindmapTreeView', () => {
  it('vẽ sơ đồ: mỗi ý là một nút, mỗi nút con có một đường nối tới nút cha', () => {
    const { container } = render(<MindmapTreeView output={output} />);
    const diagram = within(screen.getByRole('group', { name: 'Sơ đồ tư duy' }));
    expect(diagram.getAllByRole('button').map((button) => button.textContent))
      .toEqual(['Marketing', 'Mục tiêu học tập', 'Khái niệm cần nhớ', '4P', 'Nút lạc']);
    expect(container.querySelectorAll('svg path')).toHaveLength(4);
  });

  it('nút con nằm bên phải nút cha, các nhánh giữ đúng thứ tự được đưa vào', () => {
    render(<MindmapTreeView output={output} />);
    expect(left('Khái niệm cần nhớ')).toBeGreaterThan(left('Marketing'));
    expect(left('4P')).toBeGreaterThan(left('Khái niệm cần nhớ'));
    expect(top('Mục tiêu học tập')).toBeLessThan(top('Khái niệm cần nhớ'));
  });

  it('bấm vào một nút thì hiện mô tả của nút đó', () => {
    render(<MindmapTreeView output={output} />);
    expect(screen.getByText('Chủ đề trung tâm')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '4P' }));
    expect(screen.getByRole('button', { name: '4P' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Sản phẩm, giá, phân phối, xúc tiến')).toBeInTheDocument();
    expect(screen.queryByText('Chủ đề trung tâm')).not.toBeInTheDocument();
  });

  it('không treo khi các nút trỏ vòng vào nhau', () => {
    render(<MindmapTreeView output={{ nodes: [
      { id: 'a', parent_id: null, label: 'Gốc' },
      { id: 'b', parent_id: 'c', label: 'B' }, { id: 'c', parent_id: 'b', label: 'C' },
    ] }} />);
    expect(screen.getByRole('button', { name: 'Gốc' })).toBeInTheDocument();
  });
});
