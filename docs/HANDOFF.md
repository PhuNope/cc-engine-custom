# Handoff

Đọc file này rồi `docs/DEVELOPMENT_PLAN.md`. Cuối mỗi phiên đẩy code, sửa file này.

## State (2026-12-03)

- Repo: [cc-engine-custom](https://github.com/PhuNope/cc-engine-custom). Fork runtime Cocos Creator, không phải editor.
- Editor Rust và Dashboard là repo khác. Source of truth phần TypeScript thêm vào là `cocos-editor-rust/cocos-shared/engine-features/`. Thư mục `engine-features/` ở đây là bản sync.
- Workflow chủ repo: push `main`. Tag và release chỉ khi chủ repo chốt.
- Phiên này chỉ thêm docs, không `npm install`, không sửa `cocos/`.

## Phiên này đã làm

- Thêm `docs/DEVELOPMENT_PLAN.md` (E1 biên giới sync, E2 load scene từ editor, E3 preview entry, E4 giữ feature custom).
- Tạo handoff này.

## Chưa kiểm chứng

- `npm run build` / `build:declaration` trên máy này.
- Scene do editor xuất có load được hay chưa (editor chưa có exporter Cocos `.scene`, phase 3 của editor).

## Việc kế

1. E1: xác nhận `exports/base.ts` export những gì từ `engine-features/`, thêm README ngắn trong `engine-features/` nếu chưa cấm sửa tay.
2. Không viết preview entry (E3) trước khi editor chốt format export (phase 3 editor) trừ khi chủ repo bảo làm song song.
3. Không sửa file trong `engine-features/` như thể đó là nguồn.

## Bẫy

- Sửa `engine-features/` ở repo này rồi sync đè từ editor sẽ mất. Sửa phía `cocos-shared` trước.
- Đừng commit `node_modules`.
- Đừng refactor `cocos/` "cho sạch" khi không có bug.

## Log

- 2026-12-03 — Thêm development plan + handoff. Không đổi runtime.
