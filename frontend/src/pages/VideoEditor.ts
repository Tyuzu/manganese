import '../../css/videoeditor.css';
import { consumePendingMediaUpload } from './upload-handoff';
import {
	div,
} from '../components/ui/dom';
import {
	createVideoUploadDropzone,
} from './video-editor/editor-shell';
import { createPlaybackControls } from './video-editor/player';
import {
	DEFAULT_CAPTION_STYLE,
	DEFAULT_FILTERS,
	DEFAULT_PLAYBACK_CURVE,
	type AudioTrack,
	type BlendMode,
	type CaptionTrack,
	type ClipTransition,
	type MaskItem,
	type MaskType,
	type PlaybackCurve,
	type TimedCaption,
	type TimelineClipSegment,
	type VideoEditorState,
	type VideoFilters,
	type VideoTab,
} from './video-editor/types';
import {
	createVideoStageElements
} from './video-editor/dom';
import {
	clampValue,
	formatTime,
} from './video-editor/utils';
import { createVideoPlaybackController } from './video-editor/playback-controller';
import {
	createVideoExportController
} from './video-editor/export-pipeline';
import {
	createThumbnailStripGenerator
} from './video-editor/thumbnails';
import {
	createVideoSourceController
} from './video-editor/source';
import { createVideoEditorWorkspaceRuntime } from './video-editor/workspace-runtime';
import {
	bindVideoPreviewInteraction
} from './video-editor/interaction';
import {
	type SerializedEditorStateInput,
} from './video-editor/editor-state';
import { createVideoEditorStateController } from './video-editor/state-controller';
import { createVideoProjectRuntime } from './video-editor/project-runtime';
import {
	seekVideoTo as seekVideoToController,
} from './video-editor/media';
import { createPreviewEffects } from './video-editor/preview-effects';
import { createVideoTimelineRuntime } from './video-editor/timeline-runtime';
import { createVideoEditorToolRuntime } from './video-editor/tool-runtime';
export async function createVideoEditorPage(): Promise < HTMLElement > {
	const pendingUpload = consumePendingMediaUpload('/videos');
	// ============================================================
	// 1. EDITOR STATE
	// ============================================================
	let videoFile: File | null = null;
	let videoUrl: string | null = null;
	let isVideoReady = false;
	let setEditorReady = (_ready: boolean) => {};
	let uploadPrompt: HTMLElement | null = null;
	let setUploadFeedback = (_message: string, _isError = false) => {};
	let syncAudioTracks = () => {};
	let currentTime = 0;
	let duration = 0;
	let volume = 1;
	let activeTab: VideoTab = 'timeline';
	let trimStart = 0;
	let trimEnd = 0;
	let playbackRate = 1;
	let aspectRatio: VideoEditorState['aspectRatio'] = '16:9';
	let rotation = 0;
	let flipH = false;
	let flipV = false;
	let previewQuality: VideoEditorState['previewQuality'] = '1';
	let captionText = '';
	let captionSegments: TimedCaption[] = [];
	let audioTracks: AudioTrack[] = [];
	let captionTracks: CaptionTrack[] = [];
	let activeCaptionTrackId: number | null = null;
	let captionSize = DEFAULT_CAPTION_STYLE.size;
	let captionWeight = DEFAULT_CAPTION_STYLE.weight;
	let captionBg = DEFAULT_CAPTION_STYLE.background;
	let captionShadow = DEFAULT_CAPTION_STYLE.shadow;
	let captionX = DEFAULT_CAPTION_STYLE.x;
	let captionY = DEFAULT_CAPTION_STYLE.y;
	let activeTransition: ClipTransition = 'none';
	let clipSegments: TimelineClipSegment[] = [];
	let activeBlendMode: BlendMode = 'normal';
	let masks: MaskItem[] = [];
	let activeMaskTool: MaskType = 'rect';
	let pendingMask: MaskItem | null = null;
	let playbackCurve: PlaybackCurve = structuredClone(DEFAULT_PLAYBACK_CURVE, );
	let cubeLut: VideoEditorState['cubeLut'] = null;
	let exportResolution: '720p' | '1080p' | '4k' = '1080p';
	let exportFps: 24 | 30 | 60 = 30;
	let exportFormat: 'webm' | 'mp4' = 'webm';
	let exportBitrate = 5_000_000;
	let isRendering = false;
	let exportCancelled = false;
	let renderProgress = 0;
	let mediaRecorder: MediaRecorder | null = null;
	let renderChunks: Blob[] = [];
	let renderAnimationFrame = 0;
	const filters: VideoFilters = {
		...DEFAULT_FILTERS
	};
	const viewportZoom = {
		zoomLevel: 1,
		panX: 0,
		panY: 0,
		isDragging: false,
		startX: 0,
		startY: 0,
	};
	let interactionModeEnabled = false;
	let previewEffects!: ReturnType<typeof createPreviewEffects>;
	let toolRenderer: ReturnType<typeof createVideoEditorToolRuntime>['renderer'] | null = null;
	// ============================================================
	// 2. VIDEO ELEMENT AND PREVIEW CONTAINERS
	// ============================================================
	const {
		videoElement,
		videoContainer,
		maskOverlay,
		captionOverlay,
		interactionToggleButton,
	} = createVideoStageElements();
	videoElement.volume = volume;
	const {
		zoomViewport,
		clampViewportZoom
	} = bindVideoPreviewInteraction({
		videoElement,
		videoContainer: videoContainer as HTMLDivElement,
		captionOverlay,
		interactionToggleButton,
		viewportZoom,
		getInteractionMode: () => interactionModeEnabled,
		setInteractionMode: (enabled: boolean) => {
			interactionModeEnabled = enabled;
		},
		getCaptionX: () => captionX,
		setCaptionX: (value: number) => {
			captionX = value;
			captionController.applyActiveCaptionEdits(false, true);
		},
		getCaptionY: () => captionY,
		setCaptionY: (value: number) => {
			captionY = value;
			captionController.applyActiveCaptionEdits(false, true);
		},
		pushState,
		applyVideoFilters: () => previewEffects.applyVideoFilters(),
	});
	previewEffects = createPreviewEffects({
		videoElement,
		videoContainer: videoContainer as HTMLDivElement,
		maskOverlay,
		getPendingMask: () => pendingMask,
		getMasks: () => masks,
		getPreviewQuality: () => previewQuality,
		getFlipH: () => flipH,
		getFlipV: () => flipV,
		getZoomLevel: () => viewportZoom.zoomLevel,
		getPanX: () => viewportZoom.panX,
		getPanY: () => viewportZoom.panY,
		getRotation: () => rotation,
		getFilters: () => filters,
		getCubeLut: () => cubeLut,
		clampViewportZoom,
	});
	const { applyMaskOverlay, applyVideoFilters, applyCubeLut, updateTransforms } = previewEffects;
	// ============================================================
	// 4. VIDEO TIMELINE AND PLAYBACK UI
	// ============================================================
	let timelineRuntime!: ReturnType<typeof createVideoTimelineRuntime>;
	const {
		playheadLine,
		thumbnailStrip,
		timelineRuler,
		timelineTrackArea,
		timelineView,
		captionController,
	} = timelineRuntime = createVideoTimelineRuntime({
		videoElement,
		videoContainer: videoContainer as HTMLDivElement,
		captionOverlay,
		getDuration: () => duration,
		getTrimStart: () => trimStart,
		getTrimEnd: () => trimEnd,
		getAudioTracks: () => audioTracks,
		getCaptionTracks: () => captionTracks,
		setCaptionTracks: (next) => { captionTracks = next; },
		getActiveCaptionTrackId: () => activeCaptionTrackId,
		setActiveCaptionTrackId: (next) => { activeCaptionTrackId = next; },
		getCaptionSegments: () => captionSegments,
		setCaptionSegments: (next) => { captionSegments = next; },
		getCaptionText: () => captionText,
		setCaptionText: (next) => { captionText = next; },
		getCurrentTime: () => currentTime,
		getCaptionStyle: () => ({
			size: captionSize,
			weight: captionWeight,
			background: captionBg,
			shadow: captionShadow,
			x: captionX,
			y: captionY,
		}),
		setCaptionStyle: (style) => {
			captionSize = style.size;
			captionWeight = style.weight;
			captionBg = style.background;
			captionShadow = style.shadow;
			captionX = style.x;
			captionY = style.y;
		},
		getZoomLevel: () => viewportZoom.zoomLevel,
		pushState,
		renderToolControls,
		onScrubFromClientX: (clientX) => timelineRuntime.timelineView.beginScrub(clientX),
	});
	const { updateTrimMarkers, renderTimelineRows } = timelineView;
	const {
		ensureCaptionTrack,
		syncCurrentCaptionTrack,
		applyActiveCaptionEdits,
		getCurrentCaptionStyle,
		importSubtitleFile,
		exportSubtitleFile,
		getActiveCaption,
		updateCaptions,
	} = captionController;
	// ============================================================
	// 5. PROJECT STATE, HISTORY AND SERIALIZATION
	// ============================================================
	const {
		projectHistory,
		projectLifecycleController,
		setCachedVideoFile,
		setCachedVideoDataUrl,
	} = createVideoProjectRuntime({
		getVideoFile: () => videoFile,
		serializeState: serializeEditorState,
		restoreState,
		setVideoFile: (file, restoredState) => setVideoFile(file, restoredState),
		setActiveTab: (tab) => { activeTab = tab; },
		switchTab,
		updatePlaybackRateFromCurve,
		getVideoElementSrc: () => videoElement.src,
		renderToolControls,
	});

	const videoStateController = createVideoEditorStateController({
		getCurrentState: (): SerializedEditorStateInput => ({
			trimStart,
			trimEnd,
			playbackRate,
			volume,
			aspectRatio,
			rotation,
			flipH,
			flipV,
			previewQuality,
			captionText,
			captionSegments,
			audioTracks,
			captionTracks,
			activeCaptionTrackId,
			activeTransition,
			clipSegments,
			activeBlendMode,
			masks,
			playbackCurve,
			cubeLut,
			captionSize,
			captionWeight,
			captionBg,
			captionShadow,
			captionX,
			captionY,
			filters,
			duration,
		}),
		setCurrentState: (next) => {
			trimStart = next.trimStart;
			trimEnd = next.trimEnd;
			playbackRate = next.playbackRate;
			volume = next.volume;
			aspectRatio = next.aspectRatio;
			rotation = next.rotation;
			flipH = next.flipH;
			flipV = next.flipV;
			previewQuality = next.previewQuality;
			captionText = next.captionText;
			captionSegments = next.captionSegments;
			audioTracks = next.audioTracks;
			captionTracks = next.captionTracks;
			activeCaptionTrackId = next.activeCaptionTrackId;
			activeTransition = next.activeTransition;
			clipSegments = next.clipSegments;
			activeBlendMode = next.activeBlendMode;
			masks = next.masks;
			playbackCurve = next.playbackCurve;
			cubeLut = next.cubeLut;
			captionSize = next.captionSize;
			captionWeight = next.captionWeight;
			captionBg = next.captionBg;
			captionShadow = next.captionShadow;
			captionX = next.captionX;
			captionY = next.captionY;
			Object.assign(filters, next.filters);
		},
		syncRuntime: () => {
			pendingMask = null;
			videoElement.playbackRate = playbackRate;
			videoElement.volume = volume;
			volumeSlider.value = String(volume);
			setAspectRatio(aspectRatio);
			videoElement.style.imageRendering = previewQuality === '1' ? 'auto' : 'pixelated';
			videoElement.dataset.previewQuality = previewQuality;
			updateTransforms();
			applyCubeLut();
			syncAudioTracks();
			updateCaptions();
			updateTrimMarkers();
			applyVideoFilters();
			applyMaskOverlay();
			renderToolControls();
		},
	});

	function serializeEditorState(): VideoEditorState {
		return videoStateController.serialize();
	}
	function pushState() {
		projectHistory.pushState();
	}

	function restoreState(state: Partial < VideoEditorState > , ) {
		videoStateController.restore(state);
	}
	async function hydrateProjectState() {
		await projectLifecycleController.hydrateProjectState();
	}

	function exportProjectFile() {
		projectLifecycleController.exportProjectFile();
	}
	async function importProjectFile() {
		await projectLifecycleController.importProjectFile();
	}

	function undo() {
		projectLifecycleController.undo();
	}

	function redo() {
		projectLifecycleController.redo();
	}

	function updatePlaybackRateFromCurve() {
		if (!videoElement.src || !duration) return;
		videoElement.playbackRate = playbackRate;
		videoElement.defaultPlaybackRate = playbackRate;
	}

	let playbackButton!: HTMLButtonElement;
	const playbackController = createVideoPlaybackController({
		videoElement,
		getPlayPauseButton: () => playbackButton,
		getDuration: () => duration,
		getTrimStart: () => trimStart,
		getTrimEnd: () => trimEnd,
	});
	const {
		syncPlaybackUI,
		togglePlay,
		stepFrames,
		seekToPercent,
	} = playbackController;
	const {
		timeDisplay,
		playPauseBtn,
		seekSlider,
		volumeSlider,
		playerHud,
	} = createPlaybackControls({
		onTogglePlay: togglePlay,
		onStepFrames: stepFrames,
		onSeek: (value) => seekToPercent(value),
		onVolumeChange: (value) => {
			volume = clampValue(value, 0, 1);
			videoElement.volume = volume;
			pushState();
		},
		getVolume: () => volume,
	});
	playbackButton = playPauseBtn;
	const generateThumbnailStrip = createThumbnailStripGenerator({
		thumbnailStrip,
		getVideoUrl: () => videoUrl,
		getDuration: () => duration,
	});
	const videoSourceController = createVideoSourceController({
		videoElement,
		videoContainer,
		maskOverlay,
		captionOverlay,
		getUploadPrompt: () => uploadPrompt,
		setUploadFeedback: (message, isError) => setUploadFeedback(message, isError),
		setVideoReady: (ready) => {
			isVideoReady = ready;
			setEditorReady(ready);
		},
		seekSlider,
		playheadLine,
		getVideoUrl: () => videoUrl,
		setVideoUrl: (next) => {
			videoUrl = next;
		},
		getVideoFile: () => videoFile,
		setVideoFile: (next) => {
			videoFile = next;
		},
		getDuration: () => duration,
		setDuration: (next) => {
			duration = next;
		},
		getCurrentTime: () => currentTime,
		setCurrentTime: (next) => {
			currentTime = next;
		},
		getTrimStart: () => trimStart,
		setTrimStart: (next) => {
			trimStart = next;
		},
		getTrimEnd: () => trimEnd,
		setTrimEnd: (next) => {
			trimEnd = next;
		},
		setCaptionText: (next) => {
			captionText = next;
		},
		setCaptionSegments: (next) => {
			captionSegments = next;
		},
		setAudioTracks: (next) => {
			audioTracks = next;
			syncAudioTracks();
		},
		setCaptionTracks: (next) => {
			captionTracks = next;
		},
		setMasks: (next) => {
			masks = next;
		},
		setPendingMask: (next) => {
			pendingMask = next;
		},
		setClipSegments: (next) => {
			clipSegments = next;
		},
		setPlaybackCurve: (next) => {
			playbackCurve = next;
		},
		setCubeLut: (next) => {
			cubeLut = next;
		},
		setAspectRatio,
		setVolume: (next) => {
			volume = next;
		},
		setRenderAnimationFrame: (next) => {
			renderAnimationFrame = next;
		},
		getRenderAnimationFrame: () => renderAnimationFrame,
		setMediaRecorder: (next) => {
			mediaRecorder = next;
		},
		getMediaRecorder: () => mediaRecorder,
		setExportCancelled: (next) => {
			exportCancelled = next;
		},
		getIsRendering: () => isRendering,
		setIsRendering: (next) => {
			isRendering = next;
		},
		setRenderChunks: (next) => {
			renderChunks = next;
		},
		setRenderProgress: (next) => {
			renderProgress = next;
		},
		resetHistory: () => projectHistory.resetHistory(),
		renderToolControls,
		updateCaptions,
		updateTrimMarkers,
		applyMaskOverlay,
		applyVideoFilters,
		volumeSlider,
		getFilters: () => filters,
		setFilters: (next) => {
			Object.assign(filters, next);
		},
		setViewportZoom: (next) => {
			viewportZoom.zoomLevel = next.zoomLevel;
			viewportZoom.panX = next.panX;
			viewportZoom.panY = next.panY;
			viewportZoom.isDragging = next.isDragging;
			viewportZoom.startX = next.startX;
			viewportZoom.startY = next.startY;
		},
		timeDisplay,
		formatTime,
		generateThumbnailStrip,
		syncPlaybackUI,
		updatePlaybackRateFromCurve,
		getHistoryLength: () => projectHistory.history.length,
		pushState,
		restoreState,
		setCachedVideoFile,
		setCachedVideoDataUrl,
	});
	const flushVideoSession = () => {
		void projectLifecycleController.clearProjectState();
		videoSourceController.flushVideoSession();
	};
	const setVideoFile = (file: File, restoredState ? : Partial < VideoEditorState > , ) => {
		videoSourceController.setVideoFile(file, restoredState);
	};
	const handleVideoUpload = (event: Event) => {
		videoSourceController.handleVideoUpload(event);
	};

	function updateRenderProgressUI(progress: number) {
		const safeProgress = clampValue(progress, 0, 100);
		renderProgress = safeProgress;
		toolRenderer?.updateProgress(safeProgress);
	}

	function seekVideoTo(seconds: number): Promise < void > {
		return seekVideoToController({
			videoElement,
			duration,
			seconds,
		});
	}
	const videoExportController = createVideoExportController({
		videoElement,
		getVideoFile: () => videoFile,
		getVideoUrl: () => videoUrl,
		getDuration: () => duration,
		getTrimStart: () => trimStart,
		getTrimEnd: () => trimEnd,
		getExportResolution: () => exportResolution,
		getExportFps: () => exportFps,
		getExportFormat: () => exportFormat,
		getExportBitrate: () => exportBitrate,
		getAspectRatio: () => aspectRatio,
		getRotation: () => rotation,
		getFlipH: () => flipH,
		getFlipV: () => flipV,
		getPlaybackRate: () => playbackRate,
		getVolume: () => volume,
		getCaptionSegments: () => captionSegments,
		getCaptionText: () => captionText,
		getAudioTracks: () => audioTracks,
		getCaptionTracks: () => captionTracks,
		getActiveCaptionTrackId: () => activeCaptionTrackId,
		getMasks: () => masks,
		getFilters: () => filters,
		getActiveTransition: () => activeTransition,
		getActiveBlendMode: () => activeBlendMode,
		getCurrentCaption: () => getActiveCaption(),
		getIsRendering: () => isRendering,
		setIsRendering: (next) => {
			isRendering = next;
		},
		getRenderProgress: () => renderProgress,
		setRenderProgress: (next) => {
			renderProgress = next;
		},
		setRenderChunks: (next) => {
			renderChunks = next;
		},
		getRenderChunks: () => renderChunks,
		setExportCancelled: (next) => {
			exportCancelled = next;
		},
		getExportCancelled: () => exportCancelled,
		setMediaRecorder: (next) => {
			mediaRecorder = next;
		},
		getMediaRecorder: () => mediaRecorder,
		setRenderAnimationFrame: (next) => {
			renderAnimationFrame = next;
		},
		getRenderAnimationFrame: () => renderAnimationFrame,
		updateRenderProgressUI,
		renderToolControls,
		seekVideoTo,
		syncPlaybackUI,
		updatePlaybackRateFromCurve,
	});
	async function startVideoExport() {
		await videoExportController.startVideoExport();
	}

	async function saveChanges() {
		const saved = await projectLifecycleController.persistProjectState();
		alert(saved
			? 'Your video editor changes were saved on this device.'
			: 'Unable to save your video editor changes.');
	}

	function cancelVideoExport() {
		videoExportController.cancelVideoExport();
	}

	function resetEditor() {
		toolRuntime.resetEditor();
	}
	const videoUploadDropzone = createVideoUploadDropzone({
		videoContainer,
		onFileSelected: handleVideoUpload,
		onVideoDropped: (file) => {
			projectHistory.resetHistory();
			videoSourceController.setVideoFile(file);
		},
	});
	uploadPrompt = videoUploadDropzone.emptyState;
	setUploadFeedback = videoUploadDropzone.setFeedback;
	const fileInput = videoUploadDropzone.fileInput;
	const toolContainer = div({
		className: 'tool-container',
	});
	const workspaceRuntime = createVideoEditorWorkspaceRuntime({
		fileInput,
		interactionToggleButton,
		toolContainer,
		videoContainer,
		playerHud,
		timelineRuler,
		timelineTrackArea,
		activeTab,
		onTabChange: (tabId) => switchTab(tabId),
		undo,
		redo,
		flushVideo: flushVideoSession,
		renderVideo: () => switchTab('export'),
		zoomViewport,
		resetZoom: () => {
			viewportZoom.zoomLevel = 1;
			viewportZoom.panX = 0;
			viewportZoom.panY = 0;
			applyVideoFilters();
		},
		resetEditor,
		saveChanges,
		togglePlay,
		updateTransforms,
		pushState,
		getDuration: () => duration,
		getInteractionMode: () => interactionModeEnabled,
		videoElement,
		setRotation: (value) => { rotation = value; },
		getRotation: () => rotation,
		getFlipH: () => flipH,
		setFlipH: (value) => { flipH = value; },
	});
	const { root, setVideoReady, sidePanelNav, tabs } = workspaceRuntime;
	setEditorReady = setVideoReady;
	const toolRuntime = createVideoEditorToolRuntime({
		toolContainer,
		videoElement,
		volumeSlider,
		getActiveTab: () => activeTab,
		getIsVideoReady: () => isVideoReady,
		getRenderProgress: () => renderProgress,
		getIsRendering: () => isRendering,
		getTrimStart: () => trimStart,
		getTrimEnd: () => trimEnd,
		getPlaybackRate: () => playbackRate,
		getDuration: () => duration,
		getProjectHistory: () => projectHistory,
		getClipSegments: () => clipSegments,
		getAspectRatio: () => aspectRatio,
		setPlaybackCurve: (value) => { playbackCurve = value; },
		setClipSegments: (value) => { clipSegments = value; },
		setTrimStart: (value) => { trimStart = value; },
		setTrimEnd: (value) => { trimEnd = value; },
		setPlaybackRate: (value) => { playbackRate = value; },
		updateTrimMarkers,
		renderTimelineRows,
		state: {
			filters,
			get volume() { return volume; }, setVolume: (value) => { volume = value; },
			get audioTracks() { return audioTracks; }, setAudioTracks: (value) => { audioTracks = value; },
			get captionTracks() { return captionTracks; }, setCaptionTracks: (value) => { captionTracks = value; },
			get captionSegments() { return captionSegments; }, setCaptionSegments: (value) => { captionSegments = value; },
			get captionText() { return captionText; }, setCaptionText: (value) => { captionText = value; },
			get activeCaptionTrackId() { return activeCaptionTrackId; }, setActiveCaptionTrackId: (value) => { activeCaptionTrackId = value; },
			get captionSize() { return captionSize; }, setCaptionSize: (value) => { captionSize = value; },
			get captionWeight() { return captionWeight; }, setCaptionWeight: (value) => { captionWeight = value; },
			get captionBg() { return captionBg; }, setCaptionBg: (value) => { captionBg = value; },
			get captionShadow() { return captionShadow; }, setCaptionShadow: (value) => { captionShadow = value; },
			get captionX() { return captionX; }, get captionY() { return captionY; },
			setCaptionX: (value) => { captionX = value; }, setCaptionY: (value) => { captionY = value; },
			get currentTime() { return currentTime; }, get duration() { return duration; },
			setTrimStart: (value) => { trimStart = value; }, setTrimEnd: (value) => { trimEnd = value; },
			setPlaybackRate: (value) => { playbackRate = value; },
			setViewportZoom: (value) => Object.assign(viewportZoom, value),
			get rotation() { return rotation; }, setRotation: (value) => { rotation = value; },
			get flipH() { return flipH; }, setFlipH: (value) => { flipH = value; },
			get flipV() { return flipV; }, setFlipV: (value) => { flipV = value; },
			get previewQuality() { return previewQuality; },
			setPreviewQuality: (value) => { previewQuality = value; videoElement.dataset.previewQuality = value; applyVideoFilters(); },
			get activeMaskTool() { return activeMaskTool; }, setActiveMaskTool: (value) => { activeMaskTool = value; },
			get masks() { return masks; }, setMasks: (value) => { masks = value; }, setPendingMask: (value) => { pendingMask = value; },
			get cubeLut() { return cubeLut; }, setCubeLut: (value) => { cubeLut = value; },
			get activeTransition() { return activeTransition; }, setActiveTransition: (value) => { activeTransition = value; },
			get activeBlendMode() { return activeBlendMode; }, setActiveBlendMode: (value) => { activeBlendMode = value; },
			get exportResolution() { return exportResolution; }, setExportResolution: (value) => { exportResolution = value; },
			get exportFps() { return exportFps; }, setExportFps: (value) => { exportFps = value; },
			get exportFormat() { return exportFormat; }, setExportFormat: (value) => { exportFormat = value; },
			get exportBitrate() { return exportBitrate; }, setExportBitrate: (value) => { exportBitrate = value; },
		},
		actions: {
			applyCubeLut, setAspectRatio, updateTransforms, getCurrentCaptionStyle,
			ensureCaptionTrack, syncCurrentCaptionTrack, applyActiveCaptionEdits,
			importSubtitleFile, exportSubtitleFile, pushState, renderToolControls,
			applyVideoFilters, applyMaskOverlay, updateCaptions,
		},
		startVideoExport,
		cancelVideoExport,
		exportProjectFile,
		importProjectFile,
	});
	syncAudioTracks = toolRuntime.syncAudioTracks;
	toolRenderer = toolRuntime.renderer;

	function setAspectRatio(ratio: VideoEditorState['aspectRatio'], ) {
		aspectRatio = ratio;
		const ratios: Record < VideoEditorState['aspectRatio'],
			string > = {
				'16:9': '16 / 9',
				'9:16': '9 / 16',
				'1:1': '1 / 1',
				'4:5': '4 / 5',
			};
		videoElement.style.aspectRatio = ratios[ratio];
	}

	function switchTab(tab: VideoTab) {
		activeTab = tab;
		sidePanelNav.querySelectorAll('button').forEach((element, index) => {
			const isSelected = tabs[index]?.id === tab;
			element.className = isSelected
				? 'editor-tab tab-item active'
				: 'editor-tab tab-item inactive';
			element.setAttribute('aria-selected', isSelected ? 'true' : 'false');
		});
		renderToolControls();
	}
	function renderToolControls() {
		toolRenderer?.renderToolControls();
	}
	renderToolControls();
	if (pendingUpload) {
		setVideoFile(pendingUpload.file);
	} else {
		void hydrateProjectState();
	}
	return root;
}