#!/bin/bash
# 自动复制生成的图片到项目的 public/images 文件夹

DEST_DIR="/Users/luoshui/ai_coding/pro/宝宝认知启蒙/public/images"

# 确保目标文件夹存在
mkdir -p "$DEST_DIR"

# 开始拷贝刚刚生成的所有图片
cp "/Users/luoshui/.gemini/antigravity/brain/48c2511c-5a3f-4ae9-8298-f267a2aee4ca/02_13_1776149938397.png" "$DEST_DIR/02_13_小猪.png" 2>/dev/null
cp "/Users/luoshui/.gemini/antigravity/brain/48c2511c-5a3f-4ae9-8298-f267a2aee4ca/02_14_1776149857031.png" "$DEST_DIR/02_14_小牛.png" 2>/dev/null
cp "/Users/luoshui/.gemini/antigravity/brain/48c2511c-5a3f-4ae9-8298-f267a2aee4ca/02_15_1776149872451.png" "$DEST_DIR/02_15_小马.png" 2>/dev/null
cp "/Users/luoshui/.gemini/antigravity/brain/48c2511c-5a3f-4ae9-8298-f267a2aee4ca/02_16_1776149899008.png" "$DEST_DIR/02_16_蝴蝶.png" 2>/dev/null
cp "/Users/luoshui/.gemini/antigravity/brain/48c2511c-5a3f-4ae9-8298-f267a2aee4ca/02_17_1776149962744.png" "$DEST_DIR/02_17_乌龟.png" 2>/dev/null
cp "/Users/luoshui/.gemini/antigravity/brain/48c2511c-5a3f-4ae9-8298-f267a2aee4ca/02_18_1776149977209.png" "$DEST_DIR/02_18_小鸟.png" 2>/dev/null
cp "/Users/luoshui/.gemini/antigravity/brain/48c2511c-5a3f-4ae9-8298-f267a2aee4ca/02_19_1776150022000.png" "$DEST_DIR/02_19_小羊.png" 2>/dev/null
cp "/Users/luoshui/.gemini/antigravity/brain/48c2511c-5a3f-4ae9-8298-f267a2aee4ca/02_20_1776150053266.png" "$DEST_DIR/02_20_青蛙.png" 2>/dev/null
cp "/Users/luoshui/.gemini/antigravity/brain/48c2511c-5a3f-4ae9-8298-f267a2aee4ca/02_21_1776150158663.png" "$DEST_DIR/02_21_松鼠.png" 2>/dev/null
cp "/Users/luoshui/.gemini/antigravity/brain/48c2511c-5a3f-4ae9-8298-f267a2aee4ca/02_22_1776150341032.png" "$DEST_DIR/02_22_蜗牛.png" 2>/dev/null
cp "/Users/luoshui/.gemini/antigravity/brain/48c2511c-5a3f-4ae9-8298-f267a2aee4ca/02_23_1776150366262.png" "$DEST_DIR/02_23_狐狸.png" 2>/dev/null
cp "/Users/luoshui/.gemini/antigravity/brain/48c2511c-5a3f-4ae9-8298-f267a2aee4ca/03_11_1776158039409.png" "$DEST_DIR/03_11_宝宝.png" 2>/dev/null

# 新增的两张
cp "/Users/luoshui/.gemini/antigravity/brain/48c2511c-5a3f-4ae9-8298-f267a2aee4ca/03_13_1776170187110.png" "$DEST_DIR/03_13_外婆.png" 2>/dev/null
cp "/Users/luoshui/.gemini/antigravity/brain/48c2511c-5a3f-4ae9-8298-f267a2aee4ca/03_15_1776170203629.png" "$DEST_DIR/03_15_医生.png" 2>/dev/null

echo "✅ 图片成功导入到 public/images！"
