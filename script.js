document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('clip-form');
    const urlInput = document.getElementById('url');
    const videoPreview = document.getElementById('video-preview');
    const previewInfo = document.getElementById('preview-info');
    const videoTitleSpan = previewInfo.querySelector('.video-title');
    const previewControls = document.getElementById('preview-controls');
    const setStartBtn = document.getElementById('set-start-btn');
    const setEndBtn = document.getElementById('set-end-btn');
    const startTimeInput = document.getElementById('start-time');
    const endTimeInput = document.getElementById('end-time');
    const submitBtn = document.getElementById('submit-btn');
    const btnText = submitBtn.querySelector('.btn-text');
    const loader = submitBtn.querySelector('.loader');
    const statusMessage = document.getElementById('status-message');

    // 設定面板相關元素
    const settingsToggle = document.getElementById('settings-toggle');
    const settingsPanel = document.getElementById('settings-panel');
    const apiBaseInput = document.getElementById('api-base-url');
    const saveSettingsBtn = document.getElementById('save-settings-btn');
    const sslBypassLink = document.getElementById('ssl-bypass-link');

    // 從 localStorage 載入 API Base，預設為 Hugging Face 的範例網址
    const DEFAULT_API_BASE = 'https://okok801-ytcut-backend.hf.space/';
    let API_BASE = localStorage.getItem('api_base_url') || DEFAULT_API_BASE;
    
    // 確保 API_BASE 以斜線結尾
    if (API_BASE && !API_BASE.endsWith('/')) {
        API_BASE += '/';
    }

    // 初始化設定面板輸入框與 SSL 跳轉連結
    apiBaseInput.value = API_BASE;
    updateSslLink();

    // 切換設定面板顯示/隱藏
    settingsToggle.addEventListener('click', () => {
        settingsPanel.classList.toggle('hidden');
    });

    // 儲存設定
    saveSettingsBtn.addEventListener('click', () => {
        let val = apiBaseInput.value.trim();
        if (!val) {
            val = DEFAULT_API_BASE;
        }
        if (!val.endsWith('/')) {
            val += '/';
        }
        localStorage.setItem('api_base_url', val);
        API_BASE = val;
        apiBaseInput.value = val;
        updateSslLink();
        settingsPanel.classList.add('hidden');
        showStatus('設定儲存成功！已重新載入後端 API 連線。', 'success');
        resetPreview();
    });

    function updateSslLink() {
        sslBypassLink.href = `${API_BASE}api/debug`;
    }

    let currentVideoElement = null;
    let urlTimeout = null;

    // Helper to format seconds to HH:MM:SS
    function formatTime(seconds) {
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = Math.floor(seconds % 60);
        return [h, m, s].map(v => v.toString().padStart(2, '0')).join(':');
    }

    // Handle URL input for preview
    urlInput.addEventListener('input', () => {
        clearTimeout(urlTimeout);
        const url = urlInput.value.trim();

        if (!url) {
            resetPreview();
            return;
        }

        // Debounce API requests so we don't spam requests while typing
        urlTimeout = setTimeout(async () => {
            showStatus('正在解析影片資訊...', 'info');
            resetPreview();

            try {
                const response = await fetch(`${API_BASE}api/info?url=${encodeURIComponent(url)}`);
                if (!response.ok) {
                    const errorData = await response.json().catch(() => ({}));
                    throw new Error(errorData.detail || '無法解析此影片連結');
                }

                const data = await response.json();
                
                // Show title
                videoTitleSpan.textContent = data.title;
                previewInfo.classList.remove('hidden');

                if (data.stream_url) {
                    // Render native video tag via local proxy (allows seeking & time capture)
                    const typeParam = data.platform === 'bilibili' ? '&type=video' : '';
                    const proxiedUrl = `${API_BASE}api/stream?url=${encodeURIComponent(data.stream_url)}${typeParam}`;
                    let htmlContent = `
                        <video id="native-player" controls preload="metadata">
                            <source src="${proxiedUrl}" type="video/mp4">
                            您的瀏覽器不支援 HTML5 影片播放。
                        </video>
                    `;
                    
                    // If Bilibili has an audio track, render a hidden audio element
                    if (data.platform === 'bilibili' && data.audio_url) {
                        const proxiedAudioUrl = `${API_BASE}api/stream?url=${encodeURIComponent(data.audio_url)}&type=audio`;
                        htmlContent += `
                            <audio id="sync-audio" preload="metadata" style="display: none;">
                                <source src="${proxiedAudioUrl}" type="audio/mp4">
                            </audio>
                        `;
                    }
                    
                    videoPreview.innerHTML = htmlContent;
                    videoPreview.classList.remove('hidden');
                    previewControls.classList.remove('hidden');
                    
                    const videoEl = document.getElementById('native-player');
                    currentVideoElement = videoEl;

                    if (data.platform === 'bilibili' && data.audio_url) {
                        const audioEl = document.getElementById('sync-audio');
                        
                        // Sync Video & Audio controls
                        videoEl.addEventListener('play', () => audioEl.play());
                        videoEl.addEventListener('pause', () => audioEl.pause());
                        videoEl.addEventListener('seeking', () => {
                            audioEl.currentTime = videoEl.currentTime;
                        });
                        videoEl.addEventListener('seeked', () => {
                            audioEl.currentTime = videoEl.currentTime;
                        });
                        videoEl.addEventListener('ratechange', () => {
                            audioEl.playbackRate = videoEl.playbackRate;
                        });
                        
                        // Periodic sync check to prevent drifting (max 0.3s difference)
                        videoEl.addEventListener('timeupdate', () => {
                            if (Math.abs(audioEl.currentTime - videoEl.currentTime) > 0.3) {
                                audioEl.currentTime = videoEl.currentTime;
                            }
                        });
                        
                        showStatus('解析成功！已載入 Bilibili 影音同步播放器（支援一鍵設定時間）。', 'success');
                    } else if (data.platform === 'bilibili') {
                        showStatus('解析成功！已載入 Bilibili 預覽播放器。（無聲版，支援一鍵設定時間）', 'success');
                    } else {
                        showStatus('解析成功！已載入影片播放器。', 'success');
                    }
                } 
                else if (data.platform === 'bilibili' && data.bvid) {
                    // Fallback: Render mobile-friendly HTML5 player iframe
                    videoPreview.innerHTML = `
                        <iframe src="https://www.bilibili.com/blackboard/html5mobileplayer.html?bvid=${data.bvid}&danmaku=0&autoplay=0" scrolling="no" border="0" frameborder="no" framespacing="0" allowfullscreen="true"></iframe>
                    `;
                    videoPreview.classList.remove('hidden');
                    previewControls.classList.add('hidden');
                    currentVideoElement = null;
                    showStatus('已載入 Bilibili 備用預覽播放器。（請手動填寫時間）', 'success');
                }
                else {
                    throw new Error('未支援的平台或解析失敗');
                }

            } catch (error) {
                console.error(error);
                showStatus(`預覽載入失敗: ${error.message}，伺服器可能正在休眠中。您仍可直接嘗試剪輯。`, 'error');
                resetPreview();
            }
        }, 1000);
    });

    // Control buttons to set start/end times from native player
    setStartBtn.addEventListener('click', () => {
        if (currentVideoElement) {
            startTimeInput.value = formatTime(currentVideoElement.currentTime);
        }
    });

    setEndBtn.addEventListener('click', () => {
        if (currentVideoElement) {
            endTimeInput.value = formatTime(currentVideoElement.currentTime);
        }
    });

    function resetPreview() {
        videoPreview.innerHTML = '';
        videoPreview.classList.add('hidden');
        previewInfo.classList.add('hidden');
        videoTitleSpan.textContent = '';
        previewControls.classList.add('hidden');
        currentVideoElement = null;
    }

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const url = urlInput.value;
        const startTime = startTimeInput.value;
        const endTime = endTimeInput.value;

        // Reset UI
        statusMessage.className = 'hidden';
        submitBtn.disabled = true;
        btnText.classList.add('hidden');
        loader.classList.remove('hidden');

        showStatus('雲端伺服器正在進行影片擷取中，這大約需要數十秒的時間，請稍候...', 'info');

        try {
            const response = await fetch(`${API_BASE}api/clip`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    url: url,
                    start_time: startTime,
                    end_time: endTime
                })
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new Error(errorData.detail || `請求失敗 (${response.status})`);
            }

            // Handle file download
            const blob = await response.blob();
            const downloadUrl = window.URL.createObjectURL(blob);
            
            let filename = `clip_${startTime.replace(/:/g,'-')}_${endTime.replace(/:/g,'-')}.mp4`;
            const disposition = response.headers.get('Content-Disposition');
            if (disposition && disposition.indexOf('filename=') !== -1) {
                const filenameRegex = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/;
                const matches = filenameRegex.exec(disposition);
                if (matches != null && matches[1]) { 
                    filename = matches[1].replace(/['"]/g, '');
                }
            }

            const a = document.createElement('a');
            a.style.display = 'none';
            a.href = downloadUrl;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            
            window.URL.revokeObjectURL(downloadUrl);
            document.body.removeChild(a);
            
            showStatus('🎉 影片剪輯成功！已自動為您觸發瀏覽器下載。', 'success');
        } catch (error) {
            console.error(error);
            showStatus(`剪輯失敗: ${error.message}。若剛開啟網頁，可能是雲端主機尚未完全喚醒，請等 30 秒後重新點擊「開始擷取」。`, 'error');
        } finally {
            submitBtn.disabled = false;
            btnText.classList.remove('hidden');
            loader.classList.add('hidden');
        }
    });

    function showStatus(message, type) {
        statusMessage.textContent = message;
        statusMessage.className = '';
        if (type === 'error') {
            statusMessage.classList.add('status-error');
        } else if (type === 'success') {
            statusMessage.classList.add('status-success');
        } else if (type === 'info') {
            statusMessage.classList.add('status-info');
        }
    }
});
