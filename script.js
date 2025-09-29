// --- 1. DOM 元素獲取 ---
// 獲取 HTML 中所有需要操作的元素
const singleFileInput = document.getElementById('single-file-input');
const singleFolderInput = document.getElementById('single-folder-input');
const triptychManualInput = document.getElementById('triptych-manual-input');
const triptychFolderInput = document.getElementById('triptych-folder-input');

const statusText = document.getElementById('status-text');
const progressBar = document.getElementById('progress-bar');
const downloadArea = document.getElementById('download-area');

// --- 2. 核心圖片處理函式 ---

/**
 * 將單一圖片檔案繪製到置中的 Canvas 上
 * @param {File} file - 使用者選擇的圖片檔案
 * @returns {Promise<Blob>} - 包含處理後圖片的 Blob 物件
 */
async function processSingleImage(file) {
    const TARGET_WIDTH = 1920;
    const TARGET_HEIGHT = 1080;

    // 建立一個隱藏的 canvas
    const canvas = document.createElement('canvas');
    canvas.width = TARGET_WIDTH;
    canvas.height = TARGET_HEIGHT;
    const ctx = canvas.getContext('2d');

    // 將 File 物件轉換成圖片元素
    const image = await createImageBitmap(file);

    // 計算縮放尺寸 (邏輯與 Python 版完全相同)
    const aspectRatio = image.width / image.height;
    const newHeight = TARGET_HEIGHT;
    const newWidth = Math.round(newHeight * aspectRatio);

    // 計算置中座標
    const pasteX = (TARGET_WIDTH - newWidth) / 2;
    const pasteY = (TARGET_HEIGHT - newHeight) / 2;
    
    // 繪製黑色背景和圖片
    ctx.fillStyle = 'black';
    ctx.fillRect(0, 0, TARGET_WIDTH, TARGET_HEIGHT);
    ctx.drawImage(image, pasteX, pasteY, newWidth, newHeight);

    // 將 Canvas 內容轉換為高質量的 JPG Blob
    return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.95));
}

/**
 * 將三張圖片檔案繪製到三圖拼接的 Canvas 上
 * @param {File[]} files - 包含三張圖片檔案的陣列
 * @returns {Promise<Blob>} - 包含處理後圖片的 Blob 物件
 */
async function processTriptychImage(files) {
    const TARGET_WIDTH = 1920;
    const TARGET_HEIGHT = 1080;
    const CELL_WIDTH = TARGET_WIDTH / 3;

    const canvas = document.createElement('canvas');
    canvas.width = TARGET_WIDTH;
    canvas.height = TARGET_HEIGHT;
    const ctx = canvas.getContext('2d');
    
    ctx.fillStyle = 'black';
    ctx.fillRect(0, 0, TARGET_WIDTH, TARGET_HEIGHT);

    // 平行載入所有圖片以提升速度
    const images = await Promise.all(files.map(file => createImageBitmap(file)));

    images.forEach((image, i) => {
        const aspectRatio = image.width / image.height;
        let newHeight = TARGET_HEIGHT;
        let newWidth = Math.round(newHeight * aspectRatio);

        if (newWidth > CELL_WIDTH) {
            newWidth = CELL_WIDTH;
            newHeight = Math.round(newWidth / aspectRatio);
        }
        
        const cellStartX = i * CELL_WIDTH;
        const pasteX = cellStartX + (CELL_WIDTH - newWidth) / 2;
        const pasteY = (TARGET_HEIGHT - newHeight) / 2;

        ctx.drawImage(image, pasteX, pasteY, newWidth, newHeight);
    });

    return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.95));
}

// --- 3. UI 互動與批次處理邏輯 ---

/**
 * 更新進度條和狀態文字
 * @param {number} current - 目前處理到第幾項
 * @param {number} total - 總共有幾項
 * @param {string} message - 要顯示的訊息
 */
function updateProgress(current, total, message = "處理中...") {
    const percentage = total > 0 ? Math.round((current / total) * 100) : 0;
    progressBar.value = percentage;
    statusText.textContent = `${message} (${current}/${total})`;
}

/**
 * 觸發瀏覽器下載
 * @param {Blob} blob - 要下載的檔案 Blob
 * @param {string} filename - 下載的檔案名稱
 */
function triggerDownload(blob, filename) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.textContent = `下載 ${filename}`;
    downloadArea.innerHTML = ''; // 清空舊的下載連結
    downloadArea.appendChild(link);
}

// 處理單一檔案或單圖批次的通用函式
async function handleSingleMode(files) {
    if (files.length === 0) return;
    resetStatus();

    const zip = new JSZip();
    for (let i = 0; i < files.length; i++) {
        updateProgress(i + 1, files.length, "單圖處理中");
        const blob = await processSingleImage(files[i]);
        zip.file(`single_${files[i].name.split('.')[0]}.jpg`, blob);
    }

    if (files.length === 1) {
        const blob = await processSingleImage(files[0]);
        triggerDownload(blob, `single_${files[0].name.split('.')[0]}.jpg`);
        statusText.textContent = "單圖處理完成！";
    } else {
        statusText.textContent = "正在打包 ZIP...";
        const zipBlob = await zip.generateAsync({ type: "blob" });
        triggerDownload(zipBlob, "processed_singles.zip");
        statusText.textContent = `單圖批次處理完成 ${files.length} 張！`;
    }
}

// 處理三圖拼接 (手動)
async function handleTriptychManual(files) {
    if (files.length !== 3) {
        alert("請一次選擇三張圖片！");
        return;
    }
    resetStatus();
    updateProgress(1, 1, "三圖合成中");
    const blob = await processTriptychImage(files);
    triggerDownload(blob, `triptych_manual.jpg`);
    statusText.textContent = "三圖拼接完成！";
}

// 處理三圖拼接 (資料夾批次)
async function handleTriptychFolder(files) {
    if (files.length === 0) return;
    resetStatus();

    const zip = new JSZip();
    const numImages = files.length;
    const numTriptychs = Math.floor(numImages / 3);
    const numRemainders = numImages % 3;
    let processedCount = 0;

    // 處理3合1部分
    for (let i = 0; i < numTriptychs; i++) {
        const fileGroup = [files[i*3], files[i*3+1], files[i*3+2]];
        updateProgress(++processedCount, numTriptychs + numRemainders, "處理三圖拼接");
        const blob = await processTriptychImage(fileGroup);
        zip.file(`triptych_${i+1}_${fileGroup[0].name.split('.')[0]}.jpg`, blob);
    }

    // 處理剩餘部分
    if (numRemainders > 0) {
        const remainderIndex = numTriptychs * 3;
        for (let i = 0; i < numRemainders; i++) {
            updateProgress(++processedCount, numTriptychs + numRemainders, "處理剩餘單圖");
            const blob = await processSingleImage(files[remainderIndex + i]);
            zip.file(`single_remainder_${files[remainderIndex + i].name.split('.')[0]}.jpg`, blob);
        }
    }

    statusText.textContent = "正在打包 ZIP...";
    const zipBlob = await zip.generateAsync({ type: "blob" });
    triggerDownload(zipBlob, "processed_triptychs_batch.zip");
    statusText.textContent = `批次處理完成！(${numTriptychs} 組三圖, ${numRemainders} 張單圖)`;
}

// 重設狀態
function resetStatus() {
    statusText.textContent = "準備處理...";
    progressBar.value = 0;
    downloadArea.innerHTML = '';
}

// --- 4. 事件監聽器 ---
// 將 HTML 元素的事件與 JS 函式連結起來
singleFileInput.addEventListener('change', (e) => handleSingleMode(Array.from(e.target.files)));
singleFolderInput.addEventListener('change', (e) => handleSingleMode(Array.from(e.target.files).sort((a, b) => a.name.localeCompare(b.name))));

triptychManualInput.addEventListener('change', (e) => handleTriptychManual(Array.from(e.target.files)));
triptychFolderInput.addEventListener('change', (e) => handleTriptychFolder(Array.from(e.target.files).sort((a, b) => a.name.localeCompare(b.name))));