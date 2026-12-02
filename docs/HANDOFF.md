# Handoff

Đọc file này rồi `docs/DEVELOPMENT_PLAN.md`. Cuối mỗi phiên đẩy code, sửa file này.

## State (2026-12-03)

- Repo: [cc-engine-custom](https://github.com/PhuNope/cc-engine-custom). Fork runtime Cocos Creator, không phải editor.
- Người dùng không clone repo này trước. Họ tải Dashboard; Dashboard (D0) chỉ lấy editor. Engine vẫn là folder gắn với project.
- Editor Rust và Dashboard là repo khác. Source of truth phần TypeScript thêm vào là `cocos-editor-rust/cocos-shared/engine-features/`. Thư mục `engine-features/` ở đây là bản sync.
- Workflow chủ repo: push `main`. Tag và release chỉ khi chủ repo chốt.
- Phiên này chỉ thêm docs, không `npm install`, không sửa `cocos/`.

## Phiên này đã làm

- Ghi rõ D0 của Dashboard không tải repo engine. Không đổi phase E1–E4.

## Chưa kiểm chứng

- `npm run build` / `build:declaration` trên máy này.
- Scene do editor xuất có load được hay chưa (editor chưa có exporter Cocos `.scene`, phase 3 của editor).

## Việc kế

1. E1: xác nhận `exports/base.ts` export những gì từ `engine-features/`, thêm README ngắn trong `engine-features/` nếu chưa cấm sửa tay.
2. Không viết preview entry (E3) trước khi editor chốt format export (phase 3 editor) trừ khi chủ repo bảo làm song song.
3. Không sửa file trong `engine-features/` như thể đó là nguồn.
4. Không thêm downloader engine vào repo này.

## Bẫy

- Sửa `engine-features/` ở repo này rồi sync đè từ editor sẽ mất. Sửa phía `cocos-shared` trước.
- Đừng commit `node_modules`.
- Đừng refactor `cocos/` "cho sạch" khi không có bug.

## Log

- 2026-12-03 — Plan: user chỉ tải Dashboard; repo engine không nằm trong bước cài editor.
- 2026-12-03 — Thêm development plan + handoff. Không đổi runtime.
