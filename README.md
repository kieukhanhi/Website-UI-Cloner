# Website UI Cloner — HTML + CSS + JS

V1.1.0 — HTML + CSS + JS Edition. Công cụ chạy local, mục tiêu tái tạo giao diện website thành HTML/CSS/JS độc lập, không Astro/Figma.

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

Dashboard tiếng Việt, tạo/chỉnh sửa/xóa cấu hình dự án, lưu bằng localStorage theo trình duyệt và địa chỉ Localhost; cấu hình URL, danh sách trang, chế độ khảo sát, số trang/độ sâu, kích thước và loại dữ liệu. Đã bổ sung SCAN/CAPTURE ở Bước 2; đã có CLONE và PREVIEW/COMPARE; đã có PACK. Không lưu mật khẩu hoặc URL có token. Dữ liệu trình duyệt có thể bị xóa khi dọn site data.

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

Mỗi job có thư mục workspace/<uuid>/ (gitignored), manifest.json, assets/ và captures/<sequence>-<width>/ chứa original.html nếu có response, dom.html, styles.json (computed styles, rect, pseudo, CSS rules, CSS variables), interactions.json (danh sách điều khiển), screenshot.png, assets.json và meta.json tùy cấu hình. Các file lỗi được ghi vào meta/manifest. SCAN chỉ có manifest danh sách URL. Tài nguyên lấy từ response trình duyệt, giới hạn 5 MB/file và 150 MB/job; CSS khác origin có thể không đọc được CSSOM nhưng stylesheet response có thể được lưu. Không thu thập cookie hay storage state; DOM gốc/ảnh/JS vẫn có thể chứa thông tin nhạy cảm. Workspace lưu local, không commit. Generator đã có ở Bước 3; preview ở Bước 4; chưa có PACK. Job status trong RAM, kết quả trên đĩa; khi restart cần xem manifest trong workspace. Chỉ một job tại một thời điểm; nút Dừng hủy giữa các thao tác. Cần Chromium desktop cho manual.

CI kiểm tra unit test và E2E trên Windows/Ubuntu với website fixture local; manual có cửa sổ cần nghiệm thu trên máy người dùng.

## Bước 3 — CLONE

Cập nhật source rồi chạy npm install (hoặc INSTALL.bat) để cài Cheerio, PostCSS, postcss-value-parser. Mở dashboard, chọn bộ CAPTURE hoàn tất tại CLONE; bấm Làm mới danh sách nếu vừa capture. Danh sách đọc manifest trên đĩa, kể cả sau khi restart. Bấm CLONE và xem thư mục kết quả workspace/<uuid>/website/. Mở bằng static HTTP server riêng, ví dụ trong thư mục website chạy npx http-server -a 127.0.0.1 -p 8080 nếu đã cài http-server. Không cần framework. Preview trong dashboard và visual compare thuộc Bước 4.

Đầu ra: index.html, pages/, states/ (viewport/trạng thái phụ), assets/css, assets/media, assets/js/ui.js, clone-report.json. Giữ DOM đã render, CSS gốc và media queries, rewrite URL ảnh/font/CSS import/link đã capture, sao chép tài nguyên theo hash. Chọn bản default rộng nhất cho từng trang; khác biệt DOM mobile được lưu riêng, chưa tự hợp nhất. Script gốc bị loại bỏ; runtime local hỗ trợ tab/pill, collapse, dropdown, modal theo thuộc tính phổ biến (Bootstrap/ARIA), tương tác native của HTML; carousel/slider/custom JS chưa tự tái tạo đầy đủ. Form và link ngoài/phần chưa capture bị vô hiệu; không backend, không gọi website gốc. CSP giới hạn network, iframe bị bỏ. Độ giống chưa được đo; xem cảnh báo trong clone-report.json, cần xử lý tài nguyên thiếu, CSS đặc biệt và custom UI sau khi kiểm thử. Không công khai output nếu chưa rà quyền và dữ liệu nhạy cảm. Workspace và kết quả vẫn gitignored. CI E2E kiểm tra clone fixture, CSS responsive, SVG, modal, link nội bộ và không có request ngoài.


## Bước 4 — PREVIEW & COMPARE

Cập nhật git pull origin main, npm install (thêm pixelmatch và pngjs), START.bat. Tại PREVIEW / COMPARE, làm mới danh sách, chọn một bản CLONE đã hoàn tất. PREVIEW chạy một static server 127.0.0.1 cổng riêng, chỉ phục vụ các file HTML/asset của clone đã chọn, không phục vụ workspace/manifest/capture hay API. Chọn trang, trạng thái và viewport 1440/1280/768/390; xem khung HTML thật hoặc mở tab riêng. Dừng preview để đóng server. Preview trong khung khác origin, không gửi form/không gọi backend, không dùng iframe trong mã clone.

COMPARE dùng screenshot gốc đã CAPTURE, không truy cập website gốc. Chromium chụp clone cùng viewport, DPR=1, full-page; so sánh Pixelmatch với threshold mặc định 0.1, bỏ qua anti-aliasing, ngưỡng PASS pixel mặc định 98%. Kích thước khác nhau: vùng không có ảnh đối ứng tính là khác; mẫu số là diện tích hợp của hai ảnh, không kéo giãn. Điểm tổng hợp trang chính là tỷ lệ pixel có trọng số diện tích, không tính bản thiếu ảnh. Default kiểm tra trang chính ở mỗi viewport; trạng thái thủ công đối chiếu bản state đã export riêng, không chứng minh thao tác có thể tái hiện. Kết quả phân biệt PASS/FAIL/SKIP/ERROR và lỗi JS, request, liên kết local (không click; kiểm tra file đích và anchor cùng trang). Dừng giữa các bản capture. Ảnh động, font khác máy, nội dung động có thể gây sai số. Ảnh >24MP (hoặc ảnh gốc >50MB) không so sánh, tối đa 5000 bản mỗi job. Không tự sửa clone hoặc bảo đảm độ giống 98%.

Báo cáo lưu workspace/<compare-id>/report.json, report.html, images/ (original/clone/diff). Xem lịch sử khi khởi động lại; chọn từng dòng để xem ảnh hoặc mở report HTML. Báo cáo local có dữ liệu riêng tư; không commit. PACK có ở Bước 5.


## Bước 5 — PACK / REPORT / Kho dự án
Cập nhật git pull origin main, npm install, START.bat. Chọn website đã CLONE tại PACK; tùy chọn báo cáo chi tiết CLONE và một COMPARE đã hoàn tất (gồm ảnh gốc/clone/diff). Xác nhận quyền sử dụng và đã rà dữ liệu riêng tư, bấm PACK ZIP, tải từ lịch sử. Mặc định chỉ website và báo cáo tổng hợp; không raw capture, cookie, session, cấu hình hay screenshot. ZIP lưu local workspace/<pack-id>/website.zip; lịch sử đọc từ đĩa. Giới hạn 1 GB dữ liệu file nguồn và 30000 file; không đóng gói symlink hay file ngoài allowlist. Các file tùy ý do người dùng thêm không tự xuất. PACK.bat hỗ trợ nhập clone UUID (và compare UUID tùy chọn qua tham số). CLI hỏi xác nhận YES.
Giải nén ZIP, chạy node serve.mjs (Node 22+) rồi mở http://127.0.0.1:8080. Không cần npm install trong ZIP. Có thể triển khai thư mục website trên HTTP hosting sau khi kiểm tra quyền và dữ liệu. Báo cáo reports/pack.html, summary.json, tùy chọn reports/comparison/report.html và images/.
Kho dự án local nhóm lịch sử theo project ID; dữ liệu cũ nhóm theo tên + URL. Không xóa dữ liệu trên đĩa khi xóa cấu hình localStorage. Không tự commit website thu thập, ZIP hoặc báo cáo nhạy cảm. Không đồng bộ GitHub tự động.
CI chạy test toàn chuỗi trên fixture local hai trang, hai viewport, giải nén ZIP và chạy website độc lập. Kiểm thử website bên ngoài cần người dùng chọn website có quyền sử dụng. Không cam kết giống 100% hoặc tự tái tạo toàn bộ JS/SPA/backend.


## V1.1 — Slider / Carousel
Sau git pull origin main, khởi động lại START.bat. Nên CAPTURE lại website (HTML/DOM/CSS và Assets phải bật), sau đó CLONE lại và chọn bản mới trong PREVIEW/PACK. CAPTURE nhận diện Swiper, Slick, Owl, Bootstrap, Splide, Glide, Flickity và generic có cấu trúc carousel chuẩn; lưu sliders.json cùng DOM và preload tối đa 250 URL ảnh qua trình duyệt, không tự click. Thu thập cấu hình có thể đọc được, active slide, kích thước, lazy src/srcset/background. CLONE ưu tiên ảnh lazy đã tải và thêm adapter local vào ui.js; giữ CSS/control gốc. Hỗ trợ next/prev, dots, loop dạng quay vòng, autoplay khi nhận diện được cấu hình, fade hoặc dịch track, touch ngang, breakpoint đọc được. Không chạy script gốc. COMPARE tắt autoplay của clone để giữ frame ban đầu.
Các slider virtual/API, slide chỉ sinh sau click, custom canvas/video, hiệu ứng 3D, RTL/vertical, centered/variable-width hoặc cấu hình thư viện không đọc được có thể cần xử lý bổ sung; responsive suy luận khi thiếu breakpoint. Capture cũ dùng fallback DOM nhưng nên capture lại để có ảnh và cấu hình. Không cam kết sao chép mọi slider.

## V1.2 — Workspace cleanup and slider compatibility
Kho dự án & dọn dữ liệu: mở nhóm dự án, chọn Xóa theo từng SCAN/CAPTURE/CLONE/COMPARE/ZIP hoặc toàn bộ dữ liệu của nhóm. Xem số lượng các kết quả phụ thuộc trước khi xác nhận. Dữ liệu chuyển vào workspace/.trash/<batch-id>/, không tự xóa vĩnh viễn hoặc giải phóng dung lượng. Muốn khôi phục, dừng công cụ và chuyển các thư mục UUID cần thiết về workspace (không ghi đè thư mục trùng). Chỉ dọn khi tác vụ đã kết thúc; preview sẽ dừng. Không xóa ZIP đã tải về. Dữ liệu không có manifest hoàn chỉnh cần kiểm tra thủ công. Không chạy PACK.bat hoặc nhiều instance công cụ đồng thời khi dọn.
Dashboard có 5 bước đánh số, màu nhấn và liên kết điều hướng. Slider thêm nhận diện FlexSlider, bxSlider và markup banner phổ biến, hỗ trợ nút Bootstrap ngoài root, suy luận autoplay cho slider thư viện không có điều khiển khi không đọc được cấu hình. Nên CAPTURE rồi CLONE lại; sliders.json có danh sách unresolved để chẩn đoán. Không bảo đảm slider custom/API; cần URL hoặc dữ liệu mẫu để sửa chính xác.

## V1.3 — GitHub Export
Sau khi CLONE, mở 06 — EXPORT TO GITHUB, chọn bản clone và mã khách hàng (a-z, 0-9, dấu gạch ngang), kiểm tra số file/dung lượng, xác nhận quyền công khai và push. Đích cố định Website-UI-Cloner/main/customers/<slug>/; không ghi đè. Chỉ file website trong allowlist, không workspace, report, token, ảnh khảo sát. 300 MB/10000 file, tối đa 90 MB/file. Export dùng Git đã đăng nhập trên máy; không cần token trong app. Kiểm tra git --version, git config --global user.name và git config --global user.email; đăng nhập Git Credential Manager bằng Terminal trước khi dùng (app chạy non-interactive). Công cụ dùng checkout tạm, không chạm index/working tree đang chạy, không force push, không tạo branch trên GitHub. Nếu main thay đổi hoặc thư mục tồn tại, báo lỗi. Sau push, Prompt chứa exact commit nguồn và đích AI-Website-Design-Studio/main/customers/<slug>/demo-v1/. Lịch sử ở workspace/.exports, dọn workspace không xóa GitHub. Hai kho public: chỉ xuất dữ liệu có quyền công khai. Khởi tạo kho AI từ templates docs/ai-design-studio/ khi đã cấp quyền ghi. Không cần API/MCP server riêng. Chưa kiểm chứng quyền xác thực Git thực tế trên máy người dùng; CI dùng Git remote local, không push GitHub thật.
