import React from 'react';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within, waitFor, act } from '@testing-library/react';
import MindmapTreeView, { buildTree, layout } from '../components/MindmapTreeView';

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

const node = (label) => screen.getByRole('button', { name: label });
// Where a node's centre is on the canvas (the wrapper holds the position, the button sits on it).
const at = (label) => ({ x: parseFloat(node(label).parentElement.style.left), y: parseFloat(node(label).parentElement.style.top) });
const distance = (label) => Math.hypot(at(label).x, at(label).y);
const drag = (label, from, to) => {
  const button = node(label);
  fireEvent(button, new MouseEvent('pointerdown', { bubbles: true, clientX: from[0], clientY: from[1], button: 0 }));
  fireEvent(window, new MouseEvent('pointermove', { clientX: to[0], clientY: to[1] }));
  fireEvent(window, new MouseEvent('pointerup', { clientX: to[0], clientY: to[1] }));
};
const nodeLabels = () => within(screen.getByRole('group', { name: 'Sơ đồ tư duy' })).getAllByRole('button')
  .filter((button) => !button.hasAttribute('aria-expanded')).map((button) => button.textContent);

describe('MindmapTreeView', () => {
  it('ban đầu vẽ nút gốc và các nhánh chính, mỗi nút con có một đường nối tới nút cha', () => {
    render(<MindmapTreeView output={output} />);
    expect(nodeLabels()).toEqual(['Marketing', 'Mục tiêu học tập', 'Khái niệm cần nhớ', 'Chưa phân nhánh']);
    expect(screen.getByTestId('mindmap-canvas').querySelectorAll('svg path')).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Mở nhánh Khái niệm cần nhớ' })).toHaveTextContent('+1');
    expect(screen.queryByRole('button', { name: /nhánh Mục tiêu học tập/ })).toBeNull();   // a leaf has nothing to open
  });

  it('mở rồi thu gọn một nhánh; gốc ở giữa, nhánh nằm hai bên và ý con nằm xa gốc hơn nhánh cha', () => {
    render(<MindmapTreeView output={output} />);
    expect(at('Marketing')).toEqual({ x: 0, y: 0 });
    const branches = ['Mục tiêu học tập', 'Khái niệm cần nhớ', 'Chưa phân nhánh'];
    branches.forEach((label) => expect(distance(label)).toBeGreaterThan(200));
    expect(new Set(branches.map((label) => Math.sign(at(label).x))).size).toBeGreaterThan(1);   // spread around, not one side
    fireEvent.click(screen.getByRole('button', { name: 'Mở nhánh Khái niệm cần nhớ' }));
    expect(nodeLabels()).toContain('4P');
    expect(screen.getByTestId('mindmap-canvas').querySelectorAll('svg path')).toHaveLength(4);
    expect(distance('4P')).toBeGreaterThan(distance('Khái niệm cần nhớ'));
    fireEvent.click(screen.getByRole('button', { name: 'Thu gọn nhánh Khái niệm cần nhớ' }));
    expect(screen.queryByRole('button', { name: '4P' })).toBeNull();
  });

  it('bấm vào một nút thì hiện mô tả của nút đó', () => {
    render(<MindmapTreeView output={output} />);
    expect(screen.getByText('Chủ đề trung tâm')).toBeInTheDocument();
    fireEvent.click(node('Khái niệm cần nhớ'));
    expect(node('Khái niệm cần nhớ')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Nhánh khái niệm')).toBeInTheDocument();
    expect(screen.queryByText('Chủ đề trung tâm')).not.toBeInTheDocument();
  });

  it('chi tiết một ý gồm giải thích, các ý chính và ví dụ khi có', () => {
    render(<MindmapTreeView output={{ nodes: [
      { id: 'r', parent_id: null, label: 'Gốc', description: 'Tổng quan' },
      { id: 'a', parent_id: 'r', label: 'Hợp đồng', description: 'Thoả thuận giữa các bên.', points: ['Tự nguyện', 'Hợp pháp'], example: 'Hợp đồng mua bán nhà' },
    ] }} />);
    expect(screen.queryByRole('list', { name: 'Ý chính' })).toBeNull();          // the root has none
    fireEvent.click(node('Hợp đồng'));
    expect(within(screen.getByRole('list', { name: 'Ý chính' })).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Tự nguyện', 'Hợp pháp']);
    expect(screen.getByText('Hợp đồng mua bán nhà')).toBeInTheDocument();
  });

  it('phóng to, thu nhỏ và vừa khung', () => {
    render(<MindmapTreeView output={output} />);
    const canvas = screen.getByTestId('mindmap-canvas');
    expect(canvas.style.transform).toBe('scale(1)');
    fireEvent.click(screen.getByRole('button', { name: 'Phóng to' }));
    expect(canvas.style.transform).toBe('scale(1.25)');
    fireEvent.click(screen.getByRole('button', { name: /Cỡ 125%/ }));
    expect(canvas.style.transform).toBe('scale(1)');
    for (let step = 0; step < 8; step += 1) fireEvent.click(screen.getByRole('button', { name: 'Thu nhỏ' }));
    expect(canvas.style.transform).toBe('scale(0.3)');
    expect(screen.getByRole('button', { name: 'Thu nhỏ' })).toBeDisabled();
  });

  it('cuộn chuột phóng to quanh con trỏ và không để trang cuộn theo', () => {
    render(<MindmapTreeView output={output} />);
    const box = screen.getByRole('group', { name: 'Sơ đồ tư duy' });
    const wheel = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -200, clientX: 10, clientY: 10 });
    act(() => { box.dispatchEvent(wheel); });
    expect(wheel.defaultPrevented).toBe(true);
    expect(parseFloat(screen.getByTestId('mindmap-canvas').style.transform.replace('scale(', ''))).toBeGreaterThan(1);
  });

  it('kéo một ý thì ý đó đi theo con trỏ, các ý con đi theo, và bấm "Sắp xếp lại" thì về chỗ cũ', () => {
    render(<MindmapTreeView output={output} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mở nhánh Khái niệm cần nhớ' }));
    const before = { branch: at('Khái niệm cần nhớ'), child: at('4P'), other: at('Mục tiêu học tập') };
    drag('Khái niệm cần nhớ', [100, 100], [160, 70]);       // 60 right, 30 up at 100% zoom
    expect(at('Khái niệm cần nhớ')).toEqual({ x: before.branch.x + 60, y: before.branch.y - 30 });
    expect(at('4P')).toEqual({ x: before.child.x + 60, y: before.child.y - 30 });                    // the sub-branch follows
    expect(at('Mục tiêu học tập')).toEqual(before.other);                                             // the rest stays
    expect(screen.queryByText('Nhánh khái niệm')).toBeNull();                                         // a drag is not a click
    fireEvent.click(screen.getByRole('button', { name: /Sắp xếp lại/ }));
    return new Promise((resolve) => requestAnimationFrame(() => {
      expect(at('Khái niệm cần nhớ')).toEqual(before.branch);
      resolve();
    }));
  });

  it('kéo nền thì cả sơ đồ dịch chuyển nhưng các ý giữ nguyên vị trí với nhau', () => {
    render(<MindmapTreeView output={output} />);
    const box = screen.getByRole('group', { name: 'Sơ đồ tư duy' });
    const canvas = screen.getByTestId('mindmap-canvas');
    const origin = canvas.parentElement.style.transform;
    fireEvent(box, new MouseEvent('pointerdown', { bubbles: true, clientX: 5, clientY: 5, button: 0 }));
    fireEvent(window, new MouseEvent('pointermove', { clientX: 55, clientY: 25 }));
    fireEvent(window, new MouseEvent('pointerup', { clientX: 55, clientY: 25 }));
    expect(canvas.parentElement.style.transform).not.toBe(origin);
    expect(at('Marketing')).toEqual({ x: 0, y: 0 });
  });

  it('xem toàn màn hình, Esc để thoát', () => {
    const { container } = render(<MindmapTreeView output={output} />);
    fireEvent.click(screen.getByRole('button', { name: 'Toàn màn hình' }));
    expect(container.querySelector('section')).toHaveClass('fixed', 'inset-0');
    expect(screen.getByRole('button', { name: 'Thoát toàn màn hình' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(container.querySelector('section')).not.toHaveClass('fixed');
  });

  it('đào sâu một ý bằng AI khi trang cho phép, rồi mở nhánh đó ra', async () => {
    const onExpandNode = vi.fn().mockResolvedValue(2);
    const { rerender } = render(<MindmapTreeView output={output} onExpandNode={onExpandNode} />);
    fireEvent.click(node('Mục tiêu học tập'));
    fireEvent.click(screen.getByRole('button', { name: 'Đào sâu ý này bằng AI' }));
    expect(onExpandNode).toHaveBeenCalledWith(expect.objectContaining({ id: 'n2' }));
    expect(await screen.findByText('Đã thêm 2 ý con cho "Mục tiêu học tập".')).toBeInTheDocument();
    rerender(<MindmapTreeView output={{ ...output, nodes: [...output.nodes, { id: 'n2.a', parent_id: 'n2', label: 'Ý mới' }] }} onExpandNode={onExpandNode} />);
    expect(node('Ý mới')).toBeInTheDocument();     // the deepened branch is already open
  });

  it('báo lỗi khi AI không đào sâu được, và không có nút đào sâu khi trang không cho phép', async () => {
    const { rerender } = render(<MindmapTreeView output={output} onExpandNode={vi.fn().mockRejectedValue(new Error('AI chưa trả lời được'))} />);
    fireEvent.click(screen.getByRole('button', { name: 'Đào sâu ý này bằng AI' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('AI chưa trả lời được');
    rerender(<MindmapTreeView output={output} />);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Đào sâu ý này bằng AI' })).toBeNull());
  });

  it('ý đã đào sâu thì không gọi lại AI, và báo khi kết quả cũ được dùng lại', async () => {
    const onExpandNode = vi.fn().mockResolvedValue(null);
    render(<MindmapTreeView output={{ nodes: [
      { id: 'r', parent_id: null, label: 'Gốc' }, { id: 'a', parent_id: 'r', label: 'Đã đào', expanded_at: '2026-12-16T08:00:00' }, { id: 'b', parent_id: 'r', label: 'Chưa đào' },
    ] }} onExpandNode={onExpandNode} />);
    fireEvent.click(node('Đã đào'));
    expect(screen.queryByRole('button', { name: 'Đào sâu ý này bằng AI' })).toBeNull();
    expect(screen.getByText(/Ý này đã được đào sâu bằng AI/)).toBeInTheDocument();
    fireEvent.click(node('Chưa đào'));
    fireEvent.click(screen.getByRole('button', { name: 'Đào sâu ý này bằng AI' }));
    expect(await screen.findByText('"Chưa đào" đã được đào sâu trước đó.')).toBeInTheDocument();   // another admin was first
  });

  it('không treo khi các nút trỏ vòng vào nhau', () => {
    render(<MindmapTreeView output={{ nodes: [
      { id: 'a', parent_id: null, label: 'Gốc' },
      { id: 'b', parent_id: 'c', label: 'B' }, { id: 'c', parent_id: 'b', label: 'C' },
    ] }} />);
    expect(node('Gốc')).toBeInTheDocument();
  });
});

describe('MindmapTreeView trên điện thoại', () => {
  afterEach(() => vi.restoreAllMocks());
  const phone = () => vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(358);

  it('hiện cây dọc thay cho khung kéo thả, chi tiết mở ngay dưới ý vừa bấm', () => {
    phone();
    render(<MindmapTreeView output={output} />);
    expect(screen.queryByTestId('mindmap-canvas')).toBeNull();
    fireEvent.click(node('Khái niệm cần nhớ'));
    const item = node('Khái niệm cần nhớ').closest('li');
    expect(within(item).getByText('Nhánh khái niệm')).toBeInTheDocument();
    expect(screen.getByText('Chủ đề trung tâm')).toBeInTheDocument();   // what was open above stays open
    fireEvent.click(node('Khái niệm cần nhớ'));
    expect(screen.queryByText('Nhánh khái niệm')).toBeNull();
  });

  it('mở và thu gọn nhánh, ý con nằm trong nhánh cha', () => {
    phone();
    render(<MindmapTreeView output={output} />);
    expect(screen.queryByRole('button', { name: '4P' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Mở nhánh Khái niệm cần nhớ' }));
    expect(within(node('Khái niệm cần nhớ').closest('li')).getByRole('button', { name: '4P' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thu gọn nhánh Khái niệm cần nhớ' }));
    expect(screen.queryByRole('button', { name: '4P' })).toBeNull();
  });
});

describe('buildTree', () => {
  const ids = (list = []) => list.map((item) => item.id);

  it('ý có cha không tồn tại hoặc trỏ vòng vào nhau nằm ở "Chưa phân nhánh", không mất và không lẫn vào nhánh chính', () => {
    const { childrenByParent } = buildTree([
      { id: 'r', parent_id: null }, { id: 'a', parent_id: 'r' }, { id: 'lost', parent_id: 'missing' }, { id: 'kid', parent_id: 'lost' },
      { id: 'b', parent_id: 'c' }, { id: 'c', parent_id: 'b' },
    ]);
    expect(ids(childrenByParent.r)).toEqual(['a', '__unassigned']);
    expect(ids(childrenByParent.__unassigned)).toEqual(['lost', 'b']);
    expect(ids(childrenByParent.lost)).toEqual(['kid']);
    expect(ids(childrenByParent.b)).toEqual(['c']);
    expect(ids(childrenByParent.c)).toEqual([]);
  });

  it('dữ liệu đúng thì không có nhánh "Chưa phân nhánh"', () => {
    const { childrenByParent } = buildTree([{ id: 'r', parent_id: null }, { id: 'a', parent_id: 'r' }]);
    expect(ids(childrenByParent.r)).toEqual(['a']);
  });
});

describe('layout', () => {
  const nodes = [
    { id: 'r', label: 'Gốc' },
    ...Array.from({ length: 8 }, (_, index) => ({ id: `b${index}`, parent_id: 'r', label: `Nhánh ${index}` })),
    ...Array.from({ length: 6 }, (_, index) => ({ id: `c${index}`, parent_id: 'b0', label: `Con ${index} ${'rất dài '.repeat(index * 3)}` })),
  ];
  const { childrenByParent } = buildTree(nodes);
  const closed = layout(nodes[0], childrenByParent, new Set()).placed;
  const open = layout(nodes[0], childrenByParent, new Set(['b0'])).placed;
  const find = (placed, id) => placed.find((row) => row.node.id === id);

  it('gốc ở giữa, nửa số nhánh mỗi bên, không hai ý nào chồng lên nhau', () => {
    expect(open[0]).toMatchObject({ x: 0, y: 0 });
    expect(open.filter((row) => row.depth === 1 && row.x < 0)).toHaveLength(4);
    expect(open.filter((row) => row.depth === 1 && row.x > 0)).toHaveLength(4);
    for (const a of open) for (const b of open) if (a !== b) {
      expect(Math.abs(a.x - b.x) >= (a.width + b.width) / 2 || Math.abs(a.y - b.y) >= (a.height + b.height) / 2).toBe(true);
    }
  });

  it('mở một nhánh không đổi cột hay bên của ý nào, và bên kia đứng yên', () => {
    closed.forEach((row) => expect(find(open, row.node.id).x).toBe(row.x));
    closed.filter((row) => row.x > 0).forEach((row) => expect(find(open, row.node.id).y).toBe(row.y));
  });
});
