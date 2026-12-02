# Handoff

Đọc file này rồi `docs/DEVELOPMENT_PLAN.md`. Cuối mỗi phiên đẩy code, sửa file này.

## State (2026-12-03)

- Repo: [cc-engine-custom](https://github.com/PhuNope/cc-engine-custom). Fork runtime Cocos Creator, không phải editor.
- `engine-features/` là bản sync. README ở đó cấm sửa tay. Nguồn: `cocos-editor-rust/cocos-shared/engine-features/`.
- `exports/base.ts` có `export * from '../engine-features'`. `engine-features/index.ts` export: ScriptableObject, Serialization, ComponentQuery, SceneFormat, InspectorAttributes, EditorApi.
- Dashboard D0 không tải repo này.
- Workflow: push `main`. Không tag.
- Phiên này không `npm install`, không sửa `cocos/`.

## Phiên này đã làm

- E1.1 và E1.2: README synced-copy, danh sách file khớp `index.ts`.

## Chưa kiểm chứng

- `npm run build` / `build:declaration`.
- Scene do editor xuất (editor chưa có exporter `.scene`, phase 3).

## Việc kế

1. E1.3 khi có máy chạy được `npm run build:declaration`. Ghi phiên bản Node (`.nvmrc` đang là 18.17.0).
2. Không viết preview (E3) trước phase 3 của editor.
3. Không sửa file feature ở repo này như thể đó là nguồn.

## Bẫy

- Sửa `engine-features/` ở đây rồi sync từ editor sẽ mất.
- Đừng commit `node_modules`.
- Đừng refactor `cocos/` khi không có bug.

## Log

- 2026-12-03 — README `engine-features`: bản sync, đủ 6 file. `exports/base.ts` đã re-export.
- 2026-12-03 — Plan: user chỉ tải Dashboard; repo engine không nằm trong bước cài editor.
- 2026-12-03 — Thêm development plan + handoff. Không đổi runtime.
