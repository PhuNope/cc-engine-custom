# Development plan — cc-engine-custom

Ngày: 2026-12-03. Context phiên: [HANDOFF.md](HANDOFF.md).

## Mục tiêu

Giữ runtime Cocos Creator (TypeScript + native có sẵn) để project thật chạy được, và thêm đúng phần editor Rust cần: feature TypeScript dùng chung, load scene/prefab do editor xuất, entry preview cho Game panel.

Repo này là fork engine, không phải chỗ viết editor. Editor là `cocos-editor-rust`. Dashboard là `cocos-dashboard-rust`.

Người dùng không tải repo này trước. Họ chỉ tải Dashboard, rồi Dashboard lấy **editor** (release, git `main`, hoặc folder). Engine vẫn là folder project trỏ tới (Cocos Creator đã cài hoặc custom engine). Dashboard không clone repo này trong phase D0; D4.4 có nút tải/cập nhật custom engine riêng.

## Nguyên tắc (không phá)

- Không viết lại `cocos/`, renderer, physics, animation. Sửa tối thiểu, có lý do, kèm test hoặc bước tái hiện.
- Feature của mình (ScriptableObject, serialization, editor API, scene format phụ) có source of truth ở repo editor: `cocos-shared/engine-features/`. Bản trong `engine-features/` của repo này là bản đã sync. Sửa ở editor rồi sync. Không sửa bản sync rồi quên phía editor.
- Re-export cho `import { ... } from 'cc'` đi qua `exports/base.ts` như hiện tại.
- Theo style TypeScript của engine (`docs` coding style của Cocos nếu đụng file `cocos/`).
- `npm install` không commit `node_modules`.
- Push `main`. Không tag, không đóng gói release cho đến khi chủ repo chốt.
- Mỗi lần đẩy code, cập nhật [HANDOFF.md](HANDOFF.md).

## Baseline đã có

- Cây Cocos engine đầy đủ (`cocos/`, `pal/`, `platforms/`, `exports/`, `native` nếu có trong tree gốc).
- `engine-features/` đã được editor sync (ScriptableObject, Serialization, EditorApi, SceneFormat, InspectorAttributes, ComponentQuery).
- Editor gọi `npm install` và `npm run build` / `build:declaration` khi user bấm Compile Engine. Editor không compile TypeScript thay engine.

## Thứ tự làm

### Phase E1 — Chốt biên giới feature (làm trước khi sửa logic)

E1.1 và E1.2 xong 2026-12-03: `exports/base.ts` re-export `engine-features`, `index.ts` export 6 file, README cấm sửa bản sync. E1.3 (build declaration) chưa chạy.

| # | Việc | Xong khi |
|---|---|---|
| E1.1 | Liệt kê file `engine-features/` đang được `exports/base.ts` export | Một mục trong HANDOFF hoặc đầu file plan này được cập nhật nếu danh sách lệch. |
| E1.2 | Quy ước sync | README ngắn `engine-features/README.md` (chỉ nếu chưa có): "đừng sửa tay; nguồn là cocos-shared". Không đụng file generated khác. |
| E1.3 | Build declaration | `npm run build:declaration` hoặc `npm run build` chạy được trên máy dev sau `npm install`. Ghi phiên bản Node (`.nvmrc`) vào HANDOFF. |

### Phase E2 — Nhận scene/prefab từ editor

Phụ thuộc editor phase 3 (exporter). Engine không đoán format riêng của editor. 2026-12-03: E2.1–E2.3 có smoke harness `npm run test:editor-export -- <fixture-dir>` dùng engine ESM thật + Chromium, xem [EDITOR_EXPORT_SMOKE.md](EDITOR_EXPORT_SMOKE.md). Chưa chạy end-to-end; chưa đạt tiêu chí nghiệm thu E2.

| # | Việc | Chỗ đụng | Xong khi |
|---|---|---|---|
| E2.1 | Khớp hợp đồng | `engine-features/SceneFormat.ts` là mô tả phía TS; deserializer nằm ở đường load scene sẵn của Cocos nếu format đã là `.scene` 3.8 | Một scene mẫu xuất từ editor (`sample` tối thiểu: 1 node, 1 sprite hoặc 1 script rỗng, 1 transform) load bằng API engine không throw. |
| E2.2 | Script component | Class `@ccclass` trên node resolve được khi class đã register | Property số/string/bool/vec khôi phục. Property chưa hỗ trợ ghi vào HANDOFF, không nuốt lỗi. |
| E2.3 | Prefab instance | Load prefab + instance trong scene | Sai khác so với Cocos gốc được ghi rõ (nested, variant) thay vì im lặng mất override. |

### Phase E3 — Entry cho preview của editor

Editor phase 4 gọi entry này.

| # | Việc | Xong khi |
|---|---|---|
| E3.1 | Trang preview nhỏ | Một HTML/JS trong thư mục cố định (ví dụ `preview/` hoặc tài liệu trỏ vào output build web của editor) boot engine, load một scene JSON/`.scene`, chạy `director`. |
| E3.2 | Pause / step | Hai hàm toàn cục hoặc message, ví dụ `globalThis.__ccPreview.pause()` và `.step()`, đủ để editor gọi. Không sửa vòng đời Director nếu hook có sẵn. |
| E3.3 | Không kéo editor vào engine | Entry không import Rust, không biết egui. |

### Phase E4 — Giữ feature custom ổn

| Feature | Việc | Xong khi |
|---|---|---|
| ScriptableObject | Load `.asset` JSON từ runtime | Một test hoặc scene mẫu đọc field. |
| ISerializable / callback | `deserializeValue` vẫn chạy | Không regress đường deserialize hiện có. |
| getComponent theo interface | Registry class implement interface | Helper trong `engine-features` còn được export từ `cc`. |

Chỉ thêm feature engine mới khi editor plan có phase yêu cầu. Không thêm hệ ECS thứ hai.

## Ngoài phạm vi

- Viết editor bằng TypeScript lần nữa.
- Port engine sang Rust.
- Đổi render pipeline sang URP/HDRP (đó là Unity).
- Tag release, gói native đầy đủ, cho đến khi chủ repo chốt.
- Trình cài engine nằm trong Dashboard. D0 của Dashboard chỉ tải editor, không tải repo này.

## Định nghĩa xong một việc

1. Diff nhỏ, đúng biên giới sync.
2. Lệnh build đã ghi trong HANDOFF chạy được, hoặc HANDOFF nói rõ chưa chạy và lý do.
3. Push `main`. Không tag.
