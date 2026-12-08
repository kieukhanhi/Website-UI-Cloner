# Website UI Cloner — HTML + CSS + JS

V0.3.0 — Bước 3/5. Công cụ chạy local, mục tiêu tái tạo giao diện website thành HTML/CSS/JS độc lập, không Astro/Figma.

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

Dashboard tiếng Việt, tạo/chỉnh sửa/xóa cấu hình dự án, lưu bằng localStorage theo trình duyệt và địa chỉ Localhost; cấu hình URL, danh sách trang, chế độ khảo sát, số trang/độ sâu, kích thước và loại dữ liệu. Đã bổ sung SCAN/CAPTURE ở Bước 2; đã có CLONE; chưa có PREVIEW/COMPARE/PACK. Không lưu mật khẩu hoặc URL có token. Dữ liệu trình duyệt có thể bị xóa khi dọn site data.

Kiểm thử: `npm test`; sau khi cài Chromium: `npm run test:e2e`.
CI chạy trên Windows và Ubuntu khi push main. Bước 1 dùng npm install; sẽ chuẩn hóa lockfile khi có thể sinh và kiểm chứng bằng npm.

## Kế hoạch

1. Khởi tạo công cụ, dashboard, Windows scripts, CI.
2. SCAN & CAPTURE.
3. CLONE HTML/CSS/JS.
4. PREVIEW & COMPARE.
5. PACK, báo cáo, kiểm thử thực tế.

Chỉ repository này, branch main. Không branch phụ, PR hay sửa repo khác. Không đưa dữ liệu nhạy cảm hoặc tài nguyên không được phép công khai lên GitHub.

## Bước 2 — SCAN & CAPTURE

Sau khi cập nhật bằng git pull origin main, chạy INSTALL.bat nếu cần cài Chromium, rồi START.bat.
Lưu dự án, chọn dự án tại SCAN & CAPTURE, xác nhận quyền khảo sát. SCAN tìm URL cùng origin (sitemap.xml/index, liên kết HTML, giới hạn độ sâu/số trang); chọn trang thành công rồi CAPTURE.
Auto: thu thập từng trang ở mỗi viewport đã chọn; chỉ điều hướng, cuộn để tải lazy content, không tự click hay submit. Manual: mở Chromium có giao diện, tự thao tác menu/tab/popup, chọn chiều rộng và bấm Capture trạng thái trên dashboard. Có thể bật POST cùng origin tạm thời để tự đăng nhập, tắt ngay sau đó; chỉ dùng tài khoản được phép. SSO khác origin, WebSocket và service worker bị chặn. Không dùng chức năng đăng nhập nếu không có quyền hoặc nếu không chấp nhận các request POST cùng origin trong thời gian bật. Không có cơ chế bảo đảm mọi GET là read-only; hãy dùng môi trường test và phạm vi được duyệt. Không tự động chụp tất cả trạng thái động; manual capture là cách ghi lại trạng thái cụ thể.

Mỗi job có thư mục workspace/<uuid>/ (gitignored), manifest.json, assets/ và captures/<sequence>-<width>/ chứa original.html nếu có response, dom.html, styles.json (computed styles, rect, pseudo, CSS rules, CSS variables), interactions.json (danh sách điều khiển), screenshot.png, assets.json và meta.json tùy cấu hình. Các file lỗi được ghi vào meta/manifest. SCAN chỉ có manifest danh sách URL. Tài nguyên lấy từ response trình duyệt, giới hạn 5 MB/file và 150 MB/job; CSS khác origin có thể không đọc được CSSOM nhưng stylesheet response có thể được lưu. Không thu thập cookie hay storage state; DOM gốc/ảnh/JS vẫn có thể chứa thông tin nhạy cảm. Workspace lưu local, không commit. Generator đã có ở Bước 3; chưa có preview hay PACK. Job status trong RAM, kết quả trên đĩa; khi restart cần xem manifest trong workspace. Chỉ một job tại một thời điểm; nút Dừng hủy giữa các thao tác. Cần Chromium desktop cho manual.

CI kiểm tra unit test và E2E trên Windows/Ubuntu với website fixture local; manual có cửa sổ cần nghiệm thu trên máy người dùng.

## Bước 3 — CLONE

Cập nhật source rồi chạy npm install (hoặc INSTALL.bat) để cài Cheerio, PostCSS, postcss-value-parser. Mở dashboard, chọn bộ CAPTURE hoàn tất tại CLONE; bấm Làm mới danh sách nếu vừa capture. Danh sách đọc manifest trên đĩa, kể cả sau khi restart. Bấm CLONE và xem thư mục kết quả workspace/<uuid>/website/. Mở bằng static HTTP server riêng, ví dụ trong thư mục website chạy npx http-server -a 127.0.0.1 -p 8080 nếu đã cài http-server. Không cần framework. Preview trong dashboard và visual compare thuộc Bước 4.

Đầu ra: index.html, pages/, states/ (viewport/trạng thái phụ), assets/css, assets/media, assets/js/ui.js, clone-report.json. Giữ DOM đã render, CSS gốc và media queries, rewrite URL ảnh/font/CSS import/link đã capture, sao chép tài nguyên theo hash. Chọn bản default rộng nhất cho từng trang; khác biệt DOM mobile được lưu riêng, chưa tự hợp nhất. Script gốc bị loại bỏ; runtime local hỗ trợ tab/pill, collapse, dropdown, modal theo thuộc tính phổ biến (Bootstrap/ARIA), tương tác native của HTML; carousel/slider/custom JS chưa tự tái tạo đầy đủ. Form và link ngoài/phần chưa capture bị vô hiệu; không backend, không gọi website gốc. CSP giới hạn network, iframe bị bỏ. Độ giống chưa được đo; xem cảnh báo trong clone-report.json, cần xử lý tài nguyên thiếu, CSS đặc biệt và custom UI sau khi kiểm thử. Không công khai output nếu chưa rà quyền và dữ liệu nhạy cảm. Workspace và kết quả vẫn gitignored. CI E2E kiểm tra clone fixture, CSS responsive, SVG, modal, link nội bộ và không có request ngoài.
