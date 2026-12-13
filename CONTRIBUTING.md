# Đưa code lên staging (test.ptitai.org)

1. Tạo nhánh của bạn từ `staging`: `git fetch origin && git switch -c feature/ten-viec origin/staging`
2. Push nhánh, rồi mở Pull Request **vào `staging`** (không phải `main`).
3. GitHub Actions chạy job `test`. Đạt thì PR **tự merge**. Lỗi thì sửa và push tiếp vào cùng nhánh.
4. Sau khi merge, server tự build lại service trong vài phút.

Lưu ý:
- Không push thẳng vào `staging` được.
- Nếu GitHub báo nhánh bị cũ, bấm **Update branch**; test sẽ chạy lại.
- PR từ fork không tự merge, cần người có quyền bấm Merge.
- PR sửa `.github/workflows/` **vẫn tự merge** nếu job `test` của chính PR đó đạt. Đừng nới lỏng test ở đó.
- Commit chỉ sửa file `.md` hoặc `.github/` thì server không build lại.
