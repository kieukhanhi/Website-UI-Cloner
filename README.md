# Website UI Cloner — HTML + CSS + JS

V0.1.0 — Bước 1/5. Công cụ chạy local, mục tiêu tái tạo giao diện website thành HTML/CSS/JS độc lập, không Astro/Figma.

## Chạy trên Windows

Cài Node.js 22 LTS hoặc mới hơn và Git. Trong PowerShell:

```powershell
git clone https://github.com/kieukhanhi/Website-UI-Cloner.git
cd Website-UI-Cloner
.\INSTALL.bat
.\START.bat
```

Mở http://127.0.0.1:4177. Giữ cửa sổ START mở; Ctrl+C để dừng. Nếu cổng bận, chạy `$env:PORT=4178; npm start` rồi mở cổng tương ứng.

Có thể chạy thủ công: `npm install`, `npm run install:browser`, `npm start`.

## Bước 1

Dashboard tiếng Việt, tạo/chỉnh sửa/xóa cấu hình dự án, lưu bằng localStorage theo trình duyệt và địa chỉ Localhost; cấu hình URL, danh sách trang, chế độ khảo sát, số trang/độ sâu, kích thước và loại dữ liệu. Chưa gửi request đến website mẫu, chưa có SCAN/CAPTURE/CLONE/PREVIEW/COMPARE/PACK. Không lưu mật khẩu hoặc URL có token. Dữ liệu trình duyệt có thể bị xóa khi dọn site data.

Kiểm thử: `npm test`; sau khi cài Chromium: `npm run test:e2e`.
CI chạy trên Windows và Ubuntu khi push main. Bước 1 dùng npm install; sẽ chuẩn hóa lockfile khi có thể sinh và kiểm chứng bằng npm.

## Kế hoạch

1. Khởi tạo công cụ, dashboard, Windows scripts, CI.
2. SCAN & CAPTURE.
3. CLONE HTML/CSS/JS.
4. PREVIEW & COMPARE.
5. PACK, báo cáo, kiểm thử thực tế.

Chỉ repository này, branch main. Không branch phụ, PR hay sửa repo khác. Không đưa dữ liệu nhạy cảm hoặc tài nguyên không được phép công khai lên GitHub.
