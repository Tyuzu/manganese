import '../../css/videoeditor.css';
import { consumePendingMediaUpload } from './upload-handoff';
import {
	div,
} from '../components/ui/dom';
import {
	createTimelineTrackShell,
	createVideoEditorTabBar,
	createVideoUploadDropzone,
} from './video-editor/editor-shell';
import {
	createPlaybackControls,
	createTimelineWidgets,
} from './video-editor/player';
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
import {
	stepVideoFrame,
	syncPlaybackButton,
	togglePlayback,
} from './video-editor/transport';
import {
	createVideoExportController
} from './video-editor/export-pipeline';
import {
	createThumbnailStripGenerator
} from './video-editor/thumbnails';
import {
	createVideoSourceController
} from './video-editor/source';
import { createAudioTrackPlayback } from './video-editor/audio-tracks';
import {
	createEditorControls
} from './video-editor/controls';
import {
	createVideoEditorPanels
} from './video-editor/panels';
import {
	createVideoEditorLayout
} from './video-editor/layout';
import {
	bindEditorShortcuts
} from './video-editor/shortcuts';
import {
	bindVideoPreviewInteraction
} from './video-editor/interaction';
import {
	applyEditorSnapshot,
	serializeEditorSnapshot,
} from './video-editor/editor-state';
import {
	createProjectHistory
} from './video-editor/history';
import {
	createProjectLifecycleController
} from './video-editor/project-lifecycle';
import {
	resetEditor as resetEditorController,
	seekVideoTo as seekVideoToController,
} from './video-editor/media';
import { createCaptionController } from './video-editor/captions-controller';
import { createPreviewEffects } from './video-editor/preview-effects';
import { createTimelineView } from './video-editor/timeline-view';
import { createVideoEditorToolRenderer } from './video-editor/tool-renderer';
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
	let isPlaying = false;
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
	let captionController!: ReturnType<typeof createCaptionController>;
	let previewEffects!: ReturnType<typeof createPreviewEffects>;
	let toolRenderer: ReturnType<typeof createVideoEditorToolRenderer> | null = null;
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
	let timelineView!: ReturnType<typeof createTimelineView>;
	const {
		playheadLine,
		trimStartMarker,
		trimEndMarker,
		trimActiveZone,
		thumbnailStrip,
		videoTrackSegment,
		timelineRuler,
		timelineTrackArea,
	} = createTimelineWidgets({
		onScrubFromClientX: (clientX: number) => {
			timelineView.beginScrub(clientX);
		},
	});
	timelineView = createTimelineView({
		videoElement,
		timelineTrackArea,
		playheadLine,
		trimStartMarker,
		trimEndMarker,
		trimActiveZone,
		videoTrackSegment,
		getDuration: () => duration,
		getTrimStart: () => trimStart,
		getTrimEnd: () => trimEnd,
		getAudioTracks: () => audioTracks,
		getCaptionTracks: () => captionTracks,
	});
	const { updateTrimMarkers, renderTimelineRows } = timelineView;
	captionController = createCaptionController({
		captionOverlay,
		videoContainer: videoContainer as HTMLDivElement,
		videoElement,
		getCaptionTracks: () => captionTracks,
		setCaptionTracks: (next) => { captionTracks = next; },
		getActiveCaptionTrackId: () => activeCaptionTrackId,
		setActiveCaptionTrackId: (next) => { activeCaptionTrackId = next; },
		getCaptionSegments: () => captionSegments,
		setCaptionSegments: (next) => { captionSegments = next; },
		getCaptionText: () => captionText,
		setCaptionText: (next) => { captionText = next; },
		getCurrentTime: () => currentTime,
		getDuration: () => duration,
		getCurrentCaptionStyle: () => ({
			size: captionSize,
			weight: captionWeight,
			background: captionBg,
			shadow: captionShadow,
			x: captionX,
			y: captionY,
		}),
		setCurrentCaptionStyle: (style) => {
			captionSize = style.size;
			captionWeight = style.weight;
			captionBg = style.background;
			captionShadow = style.shadow;
			captionX = style.x;
			captionY = style.y;
		},
		getZoomLevel: () => viewportZoom.zoomLevel,
		renderTimelineRows,
		pushState,
		renderToolControls,
	});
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
	let projectDb: IDBDatabase | null = null;
	const projectHistory = createProjectHistory({
		createSnapshot: serializeEditorState,
		restoreSnapshot: (state: Partial < VideoEditorState > ) => {
			restoreState(state);
		},
		onSnapshot: () => {
			void projectLifecycleController.persistProjectState();
		},
	});
	let cachedVideoFile: File | null = null;
	let cachedVideoDataUrl: string | null = null;
	const projectLifecycleController = createProjectLifecycleController({
		getProjectDb: () => projectDb,
		setProjectDb: (next) => {
			projectDb = next;
		},
		getCachedVideoFile: () => cachedVideoFile,
		setCachedVideoFile: (next) => {
			cachedVideoFile = next;
		},
		getCachedVideoDataUrl: () => cachedVideoDataUrl,
		setCachedVideoDataUrl: (next) => {
			cachedVideoDataUrl = next;
		},
		getVideoFile: () => videoFile,
		getSerializer: () => serializeEditorState(),
		restoreState,
		setVideoFile: (file, restoredState) => {
			setVideoFile(file, restoredState);
		},
		getProjectHistory: () => projectHistory,
		setActiveTab: (tab) => {
			activeTab = tab;
		},
		switchTab,
		updatePlaybackRateFromCurve,
		getVideoElementSrc: () => videoElement.src,
		renderToolControls,
	});

	function serializeEditorState(): VideoEditorState {
		return serializeEditorSnapshot({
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
		});
	}
	function pushState() {
		projectHistory.pushState();
	}

	function restoreState(state: Partial < VideoEditorState > , ) {
		const next = applyEditorSnapshot({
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
		}, state, );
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

	function syncPlaybackUI() {
		const isActive = !!videoElement.src && !videoElement.paused && !videoElement.ended;
		isPlaying = isActive;
		syncPlaybackButton(playPauseBtn, videoElement, isPlaying);
	}

	function togglePlay() {
		togglePlayback(videoElement, syncPlaybackUI, trimStart, trimEnd);
	}

	function stepFrames(delta: number) {
		stepVideoFrame(videoElement, duration, delta);
		syncPlaybackUI();
	}

	function seekToPercent(value: number) {
		if (!duration) return;
		videoElement.currentTime = (value / 100) * duration;
	}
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
		setCachedVideoFile: (next) => {
			cachedVideoFile = next;
		},
		setCachedVideoDataUrl: (next) => {
			cachedVideoDataUrl = next;
		},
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
		resetEditorController({
			videoElement,
			duration,
			setTrimStart: (next) => {
				trimStart = next;
			},
			setTrimEnd: (next) => {
				trimEnd = next;
			},
			setPlaybackRate: (next) => {
				playbackRate = next;
			},
			setVolume: (next) => {
				volume = next;
			},
			setAspectRatio,
			setRotation: (next) => {
				rotation = next;
			},
			setFlipH: (next) => {
				flipH = next;
			},
			setFlipV: (next) => {
				flipV = next;
			},
			setPreviewQuality: (next) => {
				previewQuality = next;
			},
			setCaptionText: (next) => {
				captionText = next;
			},
			setCaptionSegments: (next) => {
				captionSegments = next;
			},
			setAudioTracks: (next) => {
				audioTracks = next;
			},
			setCaptionTracks: (next) => {
				captionTracks = next;
			},
			setActiveCaptionTrackId: (next) => {
				activeCaptionTrackId = next;
			},
			setCaptionSize: (next) => {
				captionSize = next;
			},
			setCaptionWeight: (next) => {
				captionWeight = next;
			},
			setCaptionBg: (next) => {
				captionBg = next;
			},
			setCaptionShadow: (next) => {
				captionShadow = next;
			},
			setCaptionX: (next) => {
				captionX = next;
			},
			setCaptionY: (next) => {
				captionY = next;
			},
			setActiveTransition: (next) => {
				activeTransition = next;
			},
			setActiveBlendMode: (next) => {
				activeBlendMode = next;
			},
			setMasks: (next) => {
				masks = next;
			},
			setPendingMask: (next) => {
				pendingMask = next;
			},
			setPlaybackCurve: (next) => {
				playbackCurve = next;
			},
			setCubeLut: (next) => {
				cubeLut = next;
			},
			setFilters: (next) => {
				Object.assign(filters, next);
			},
			setClipSegments: (next) => {
				clipSegments = next;
			},
			setViewportZoom: (next) => {
				viewportZoom.zoomLevel = next.zoomLevel;
				viewportZoom.panX = next.panX;
				viewportZoom.panY = next.panY;
				viewportZoom.isDragging = next.isDragging;
				viewportZoom.startX = next.startX;
				viewportZoom.startY = next.startY;
			},
			pushState,
			renderToolControls,
			updateTransforms,
			updateCaptions,
			updateTrimMarkers,
			applyMaskOverlay,
			applyVideoFilters,
			volumeSlider,
		});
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
	const tabs: {
		id: VideoTab;label: string
	} [] = [{
		id: 'timeline',
		label: 'TRIM'
	}, {
		id: 'filters',
		label: 'FILTERS'
	}, {
		id: 'transform',
		label: 'CANVAS'
	}, {
		id: 'audio',
		label: 'AUDIO'
	}, {
		id: 'captions',
		label: 'TEXT'
	}, {
		id: 'export',
		label: 'EXPORT'
	}, ];
	const sidePanelNav = createVideoEditorTabBar({
		tabs,
		activeTab,
		onTabChange: (tabId) => switchTab(tabId),
	});
	const timelineContainer = createTimelineTrackShell({
		timelineRuler,
		timelineTrackArea,
	});
	const {
		root,
		setVideoReady,
	} = createVideoEditorLayout({
		fileInput,
		interactionToggleButton,
		toolContainer,
		videoContainer,
		playerHud,
		timelineContainer,
		sidePanelNav,
		onUndo: undo,
		onRedo: redo,
		onFlushVideo: flushVideoSession,
		onRenderVideo: () => switchTab('export'),
		zoomIn: () => zoomViewport(1.15),
		zoomOut: () => zoomViewport(1 / 1.15),
		resetZoom: () => {
			viewportZoom.zoomLevel = 1;
			viewportZoom.panX = 0;
			viewportZoom.panY = 0;
			applyVideoFilters();
		},
		resetEditor,
		saveChanges,
	});
	setEditorReady = setVideoReady;
	bindEditorShortcuts({
		undo,
		redo,
		togglePlay,
		zoomViewport,
		updateTransforms,
		pushState,
		duration: () => duration,
		interactionModeEnabled: () => interactionModeEnabled,
		videoElement,
		setRotation: (next) => {
			rotation = next;
		},
		rotationValue: () => rotation,
		flipHValue: () => flipH,
		setFlipH: (next) => {
			flipH = next;
		},
	});
	const {
		createSliderControl,
		createSelectDropdown,
		createPresetButton,
		createThumbnailPresetCard,
	} = createEditorControls({
		pushState,
		renderToolControls,
		applyVideoFilters,
		filters,
	});
	const audioTrackPlayback = createAudioTrackPlayback({
		video: videoElement,
		getTracks: () => audioTracks,
		getMasterVolume: () => volume,
	});
	syncAudioTracks = audioTrackPlayback.sync;
	const editorPanels = createVideoEditorPanels({
		toolContainer,
		filters,
		volume,
		getVolume: () => volume,
		setVolume: (next) => {
			volume = next;
			videoElement.volume = volume;
			if (volumeSlider) {
				volumeSlider.value = String(volume);
			}
		},
		audioTracks,
		getAudioTracks: () => audioTracks,
		syncAudioTracks: () => audioTrackPlayback.sync(),
		setAudioTracks: (next) => {
			audioTracks = next;
			syncAudioTracks();
		},
		captionTracks,
		getCaptionTracks: () => captionTracks,
		setCaptionTracks: (next) => {
			captionTracks = next;
		},
		captionSegments,
		getCaptionSegments: () => captionSegments,
		setCaptionSegments: (next) => {
			captionSegments = next;
		},
		captionText,
		getCaptionText: () => captionText,
		setCaptionText: (next) => {
			captionText = next;
		},
		activeCaptionTrackId,
		getActiveCaptionTrackId: () => activeCaptionTrackId,
		setActiveCaptionTrackId: (next) => {
			activeCaptionTrackId = next;
		},
		captionSize,
		getCaptionSize: () => captionSize,
		setCaptionSize: (next) => {
			captionSize = next;
		},
		captionWeight,
		getCaptionWeight: () => captionWeight,
		setCaptionWeight: (next) => {
			captionWeight = next;
		},
		captionBg,
		getCaptionBg: () => captionBg,
		setCaptionBg: (next) => {
			captionBg = next;
		},
		captionShadow,
		getCaptionShadow: () => captionShadow,
		setCaptionShadow: (next) => {
			captionShadow = next;
		},
		setCaptionX: (next) => {
			captionX = next;
		},
		setCaptionY: (next) => {
			captionY = next;
		},
		currentTime,
		getCurrentTime: () => currentTime,
		duration,
		getDuration: () => duration,
		rotation,
		getRotation: () => rotation,
		setRotation: (next) => {
			rotation = next;
		},
		flipH,
		getFlipH: () => flipH,
		setFlipH: (next) => {
			flipH = next;
		},
		flipV,
		getFlipV: () => flipV,
		setFlipV: (next) => {
			flipV = next;
		},
		setPreviewQuality: (next) => {
			previewQuality = next;
			videoElement.dataset.previewQuality = next;
			applyVideoFilters();
		},
		activeMaskTool,
		getActiveMaskTool: () => activeMaskTool,
		setActiveMaskTool: (next) => {
			activeMaskTool = next;
		},
		masks,
		getMasks: () => masks,
		setMasks: (next) => {
			masks = next;
		},
		setPendingMask: (next) => {
			pendingMask = next;
		},
		cubeLut,
		getCubeLut: () => cubeLut,
		setCubeLut: (next) => {
			cubeLut = next;
		},
		applyCubeLut,
		setAspectRatio,
		updateTransforms,
		getCurrentCaptionStyle,
		ensureCaptionTrack,
		syncCurrentCaptionTrack,
		applyActiveCaptionEdits,
		importSubtitleFile,
		exportSubtitleFile,
		pushState,
		renderToolControls,
		applyVideoFilters,
		applyMaskOverlay,
		updateCaptions,
		videoElement,
		volumeSlider,
		activeTransition,
		setActiveTransition: (next) => {
			activeTransition = next;
		},
		activeBlendMode,
		setActiveBlendMode: (next) => {
			activeBlendMode = next;
		},
		exportResolution,
		exportFps,
		exportFormat,
		exportBitrate,
		setExportResolution: (next) => {
			exportResolution = next;
		},
		setExportFps: (next) => {
			exportFps = next;
		},
		setExportFormat: (next) => {
			exportFormat = next;
		},
		setExportBitrate: (next) => {
			exportBitrate = next;
		},
		createSliderControl,
		createSelectDropdown,
		createPresetButton,
		createThumbnailPresetCard,
	});
	toolRenderer = createVideoEditorToolRenderer({
		toolContainer,
		videoElement,
		getState: () => ({
			isVideoReady,
			activeTab,
			renderProgress,
			isRendering,
			trimStart,
			trimEnd,
			duration,
			playbackRate,
			activeTransition,
			currentTime,
			clipSegments,
			exportResolution,
			exportFps,
			exportFormat,
			exportBitrate,
			activeBlendMode,
			aspectRatio,
			captionCount: captionSegments.length,
			historyIndex: projectHistory.historyIndex,
			historyLength: projectHistory.history.length,
		}),
		editorPanels,
		controls: { createSliderControl, createSelectDropdown, createPresetButton },
		setTrimStart: (value) => { trimStart = value; },
		setTrimEnd: (value) => { trimEnd = value; },
		setPlaybackRate: (value) => { playbackRate = value; },
		setActiveTransition: (value) => { activeTransition = value; },
		setActiveBlendMode: (value) => { activeBlendMode = value; },
		setExportResolution: (value) => { exportResolution = value; },
		setExportFps: (value) => { exportFps = value; },
		setExportFormat: (value) => { exportFormat = value; },
		setExportBitrate: (value) => { exportBitrate = value; },
		pushState,
		updateTrimMarkers,
		updateCaptions,
		applyVideoFilters,
		renderTimelineRows,
		startVideoExport,
		cancelVideoExport,
		exportProjectFile,
		importProjectFile,
	});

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