import axios from 'axios';
import { createSessionRefreshCoordinator, RefreshLockTimeoutError } from './sessionRefresh';
import { createDirect3DAttemptClient } from './direct3DAttempts';
import type { ImageModelAvailability, PaidImageModel } from '@/config/imageModels';
import { isPublicReadRequest, shouldAttemptTokenRefresh } from './authRefreshPolicy';
import { assetAccountIdentity, assetSessionIdentity, createAssetAccess, type AssetContext } from './assetAccess';
import type {
  Project,
  Building,
  Document,
  ProcessingStatus,
  CustomStyleExpandResponse,
  CreateProjectRequest,
  UpdateProjectRequest,
  CreateBuildingRequest,
  SiteZone,
  SiteZoneType,
  SiteZoneProperties,
  GenerationStatus,
  AITemplate,
  ArchitecturalStyle,
  RenderPreview,
  GenerationEngine,
  LayoutPreviewResponse,
  LayoutOption,
  OSMContext,
  LockedLayers,
  BoundaryAnalysisResponse,
  ModelLibraryEntry,
  MasterPlan2DGenerateRequest,
  MasterPlan2DGenerateResponse,
  MasterPlan2DOption,
  MasterPlan2DSelectResponse,
  MasterPlan2DExportResponse,
  MasterPlan3DGenerateRequest,
  MasterPlan3DGenerateResponse,
  SiteMassingResponse,
  SavedRender,
  ZoneHistoryListResponse,
  ZoneHistoryEntry,
  ZoneSnapshotRestoreResponse,
  UrbanDnaGenerateResponse,
  UrbanDnaSnapshotResponse,
  UrbanDnaScenarioListResponse,
  UrbanDnaApplyScenarioResponse,
} from '@/types';

const API_BASE_URL = import.meta.env.VITE_API_URL || '';

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15000,
});

export const direct3DAttempts = createDirect3DAttemptClient({
  api, storage: () => localStorage,
  account: () => assetAccountIdentity(localStorage.getItem('access_token')),
});

/**
 * Resolve a relative API URL (e.g. /api/v1/files/...) to an absolute URL
 * pointing at the backend. In dev the Vite proxy handles /api/ routes, but
 * in production the frontend and backend are on different domains.
 */
const assetAccess = createAssetAccess({
  baseUrl: API_BASE_URL,
  origin: () => window.location.origin,
  session: () => assetSessionIdentity(localStorage.getItem('access_token')),
  projectTicket: async (id, signal) => (await api.post(`/api/v1/shares/projects/${id}/asset-ticket`, undefined, { signal })).data,
  fileTicket: async (file_path, signal) => (await api.post('/api/v1/files/read-ticket', { file_path }, { signal })).data,
});

export function resolveApiFileUrl(url: string, context?: AssetContext): string {
  return assetAccess.resolve(url, context);
}

export interface BuildingReferenceCandidate {
  id: string;
  title: string;
  image_url: string;
  source_url: string;
  license: string;
  license_url: string;
  author: string;
  description: string;
}

export interface PhotoReferenceStatus {
  status: 'idle' | 'synthesizing' | 'references_ready' | 'model_generating' | 'completed' | 'failed';
  brief: string;
  reference_urls: string[];
  source_count: number;
  resume_available: boolean;
  error: string | null;
  reference_token_cost: number;
  model_token_cost: number;
  selected_reference_indices?: number[];
  source_provenance?: Array<Partial<BuildingReferenceCandidate> & { provider: string; sha256: string }>;
}

export const subscribeAssetTicketChanges = assetAccess.subscribe;
export const getAssetTicketRevision = assetAccess.getRevision;
export const refreshAssetTickets = assetAccess.refresh;

function normalizeSavedRender(render: SavedRender): SavedRender {
  return {
    ...render,
    image_url: resolveApiFileUrl(render.image_url),
  };
}

function formatApiDetail(detail: unknown): string | null {
  if (typeof detail === 'string') {
    const trimmed = detail.trim();
    if (trimmed.startsWith('Polygon boundary self-intersects or overlaps')) {
      return 'This outline has crossing or overlapping edges. Move its corners so the edges do not cross.';
    }
    return trimmed || null;
  }
  if (Array.isArray(detail)) {
    const parts = detail
      .map((item) => formatApiDetail(item))
      .filter((item): item is string => Boolean(item));
    return parts.length > 0 ? parts.join('; ') : null;
  }
  if (detail && typeof detail === 'object') {
    const record = detail as Record<string, unknown>;
    const location = Array.isArray(record.loc)
      ? record.loc.map((part) => String(part)).join(' > ')
      : null;
    const message = typeof record.msg === 'string'
      ? record.msg.trim()
      : typeof record.message === 'string'
        ? record.message.trim()
        : null;
    if (location && message) return `${location}: ${message}`;
    if (message) return message;
  }
  return null;
}

export function getApiErrorMessage(error: unknown, fallback = 'Something went wrong'): string {
  const response = (error as any)?.response?.data;
  return (
    formatApiDetail(response?.detail)
    || formatApiDetail(response?.message)
    || formatApiDetail((error as any)?.message)
    || fallback
  );
}
// Request interceptor for auth token
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('access_token');
  if (token && !isPublicReadRequest(config.url, config.method, config.params)) {
    config.headers.Authorization = `Bearer ${token}`;
  } else if (isPublicReadRequest(config.url, config.method, config.params)) {
    delete config.headers.Authorization;
  }
  return config;
});

const refreshSession = createSessionRefreshCoordinator({
  storage: () => localStorage,
  exchange: async refreshToken => (
    await api.post<AuthTokens>('/api/v1/auth/refresh', { refresh_token: refreshToken })
  ).data,
  withLock: async work => {
    if (typeof navigator === 'undefined' || !navigator.locks) return work();
    const controller = new AbortController();
    const timeout = setTimeout(() => { controller.abort(); }, 20000);
    try {
      return await navigator.locks.request(
        'cityprompt-auth-refresh', { mode: 'exclusive', signal: controller.signal },
        async () => {
          clearTimeout(timeout);
          return work();
        },
      );
    } catch (error) {
      if (controller.signal.aborted) throw new RefreshLockTimeoutError('Sign-in renewal is busy. Try again shortly.');
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  },
});

// Response interceptor for automatic token refresh on 401
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    if (!isPublicReadRequest(originalRequest?.url, originalRequest?.method, originalRequest?.params) && shouldAttemptTokenRefresh(
      error.response?.status,
      originalRequest?.url,
      originalRequest?._retry,
    )) {
      originalRequest._retry = true;
      const refreshToken = localStorage.getItem('refresh_token');
      if (refreshToken) {
        try {
          const data = await refreshSession(refreshToken);
          originalRequest.headers.Authorization = `Bearer ${data.access_token}`;
          return api(originalRequest);
        } catch (refreshError) {
          if (!(refreshError instanceof RefreshLockTimeoutError)
              && localStorage.getItem('refresh_token') === refreshToken) {
            localStorage.removeItem('access_token');
            localStorage.removeItem('refresh_token');
            assetAccess.clear();
            if (!/^\/(?:shared|invite)\//.test(window.location.pathname)) window.location.href = '/login';
          }
        }
      }
    }
    return Promise.reject(error);
  }
);

api.interceptors.response.use(async (response) => {
  if (!response.data || typeof response.data !== 'object' || response.data instanceof Blob
      || response.data instanceof ArrayBuffer || /(?:asset-ticket|read-ticket)$/.test(response.config.url || '')) return response;
  const route = response.config.url || '';
  // Signed previews are opaque. Decorating their URLs with read tickets would
  // change the signed payload before Apply returns it to the server.
  if (/\/site-landscape\/[^/]+\/preview$/.test(route)) return response;
  const publicToken = route.match(/\/shares\/shared\/([^/?]+)/)?.[1] || response.config.params?.share_token;
  const projectId = route.match(/\/projects\/([0-9a-f-]{36})(?:\/|$)/i)?.[1]
    || (publicToken ? response.data.id : undefined);
  response.data = await assetAccess.prepare(response.data, { projectId, shareToken: publicToken }, response.config.signal as AbortSignal | undefined);
  return response;
});

// =============================================================================
// Auth
// =============================================================================

export interface AuthUser {
  id: string;
  email: string;
  full_name?: string;
  role: string;
  is_active: boolean;
  render_credits: number;
  created_at: string;
}

export interface AuthTokens {
  access_token: string;
  refresh_token: string;
  token_type: string;
  user: AuthUser;
}

export const authApi = {
  exchangeOAuthCode: async (code: string, codeVerifier: string): Promise<AuthTokens> => {
    const { data } = await api.post('/api/v1/auth/oauth/exchange', { code, code_verifier: codeVerifier });
    return data;
  },
  register: async (email: string, password: string, fullName?: string): Promise<AuthUser> => {
    const { data } = await api.post('/api/v1/auth/register', {
      email,
      password,
      full_name: fullName,
    });
    return data;
  },

  login: async (email: string, password: string): Promise<AuthTokens> => {
    const { data } = await api.post('/api/v1/auth/login', { email, password });
    localStorage.setItem('access_token', data.access_token);
    localStorage.setItem('refresh_token', data.refresh_token);
    return data;
  },

  logout: () => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    assetAccess.clear();
  },

  me: async (): Promise<AuthUser> => {
    const { data } = await api.get('/api/v1/auth/me');
    return data;
  },

  changePassword: async (currentPassword: string, newPassword: string): Promise<{ message: string }> => {
    const { data } = await api.post('/api/v1/auth/change-password', {
      current_password: currentPassword,
      new_password: newPassword,
    });
    return data;
  },

  forgotPassword: async (email: string): Promise<{ message: string }> => {
    const { data } = await api.post('/api/v1/auth/forgot-password', { email });
    return data;
  },

  resetPassword: async (token: string, newPassword: string): Promise<{ message: string }> => {
    const { data } = await api.post('/api/v1/auth/reset-password', {
      token,
      new_password: newPassword,
    });
    return data;
  },
};

// =============================================================================
// Projects
// =============================================================================

export const projectsApi = {
  list: async (skip = 0, limit?: number): Promise<Project[]> => {
    const params: { skip: number; limit?: number } = { skip };
    if (limit !== undefined) params.limit = limit;
    const { data } = await api.get('/api/v1/projects/', { params });
    return data;
  },

  get: async (id: string): Promise<Project> => {
    const { data } = await api.get(`/api/v1/projects/${id}`);
    return data;
  },

  create: async (project: CreateProjectRequest): Promise<Project> => {
    const { data } = await api.post('/api/v1/projects/', project);
    return data;
  },

  update: async (id: string, project: UpdateProjectRequest): Promise<Project> => {
    const { data } = await api.put(`/api/v1/projects/${id}`, project);
    return data;
  },

  delete: async (id: string): Promise<void> => {
    await api.delete(`/api/v1/projects/${id}`);
  },
};

// =============================================================================
// Documents
// =============================================================================

export const documentsApi = {
  /**
   * processMode 'reference' = style-reference upload for custom render zones:
   * images skip processing entirely; PDFs get text extraction only (no AI
   * interpretation, no Building creation, no 3D generation).
   */
  upload: async (projectId: string, file: File, processMode: 'full' | 'reference' = 'full'): Promise<Document> => {
    const formData = new FormData();
    formData.append('file', file);
    const { data } = await api.post(
      `/api/v1/documents/projects/${projectId}/upload?process_mode=${processMode}`,
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' } }
    );
    return data;
  },

  get: async (documentId: string): Promise<Document> => {
    const { data } = await api.get(`/api/v1/documents/${documentId}`);
    return data;
  },

  triggerProcessing: async (documentId: string): Promise<ProcessingStatus> => {
    const { data } = await api.post(`/api/v1/documents/${documentId}/process`);
    return data;
  },

  getStatus: async (jobId: string): Promise<ProcessingStatus> => {
    const { data } = await api.get(`/api/v1/documents/status/${jobId}`);
    return data;
  },

  delete: async (documentId: string): Promise<void> => {
    await api.delete(`/api/v1/documents/${documentId}`);
  },
};

// =============================================================================
// Custom Style (user-defined zone prompt expansion)
// =============================================================================

export const customStyleApi = {
  expand: async (params: {
    project_id: string;
    zone_id?: string;
    user_prompt: string;
    document_ids?: string[];
    zone_context?: Record<string, unknown>;
    domain?: string;
  }): Promise<CustomStyleExpandResponse> => {
    // LLM expansion can take longer than the default 15s API timeout
    const { data } = await api.post('/api/v1/custom-style/expand', params, { timeout: 90000 });
    return data;
  },
};

// =============================================================================
// Buildings
// =============================================================================

export const buildingsApi = {
  list: async (projectId: string): Promise<Building[]> => {
    const { data } = await api.get(`/api/v1/buildings/projects/${projectId}/buildings`);
    return data;
  },

  create: async (projectId: string, building: CreateBuildingRequest): Promise<Building> => {
    const { data } = await api.post(`/api/v1/buildings/projects/${projectId}/buildings`, building);
    return data;
  },

  get: async (id: string): Promise<Building> => {
    const { data } = await api.get(`/api/v1/buildings/${id}`);
    return data;
  },

  update: async (id: string, building: Partial<CreateBuildingRequest>): Promise<Building> => {
    const { data } = await api.put(`/api/v1/buildings/${id}`, building);
    return data;
  },

  delete: async (id: string): Promise<void> => {
    await api.delete(`/api/v1/buildings/${id}`);
  },

  getModelUrl: async (id: string): Promise<string> => {
    const { data } = await api.get(`/api/v1/buildings/${id}/model`);
    return data.model_url;
  },

  generate: async (
    id: string,
    prompt: string,
    artStyle = 'realistic',
    negativePrompt?: string,
    style?: string,
    engine?: string,
  ): Promise<GenerationStatus> => {
    const { data } = await api.post(`/api/v1/buildings/${id}/generate`, {
      prompt,
      art_style: artStyle,
      negative_prompt: negativePrompt,
      style,
      engine,
    });
    return data;
  },

  generateFromImage: async (id: string, imageUrl: string): Promise<GenerationStatus> => {
    const { data } = await api.post(`/api/v1/buildings/${id}/generate-from-image`, {
      image_url: imageUrl,
    });
    return data;
  },

  getPhotoReferences: async (id: string): Promise<PhotoReferenceStatus> => {
    const { data } = await api.get(`/api/v1/buildings/${id}/photo-references`);
    return data;
  },

  searchPhotoReferences: async (id: string, query: string, view: string): Promise<{ candidates: BuildingReferenceCandidate[] }> => {
    const { data } = await api.post(`/api/v1/buildings/${id}/photo-reference-search`, { query, view }, { timeout: 35_000 });
    return data;
  },

  createPhotoReferences: async (id: string, photos: File[], brief: string, webReferenceIds: string[] = []): Promise<void> => {
    const body = new FormData();
    photos.forEach((photo) => body.append('photos', photo));
    body.append('brief', brief);
    body.append('web_reference_ids', JSON.stringify(webReferenceIds));
    await api.post(`/api/v1/buildings/${id}/photo-references`, body, {
      headers: { 'Content-Type': undefined },
      timeout: 150_000,
    });
  },

  resumePhotoReferences: async (id: string): Promise<void> => {
    await api.post(`/api/v1/buildings/${id}/photo-references/resume`);
  },

  generatePhotoModel: async (id: string, selectedReferenceIndices: number[]): Promise<GenerationStatus> => {
    const { data } = await api.post(`/api/v1/buildings/${id}/photo-model`, {
      selected_reference_indices: selectedReferenceIndices,
    });
    return data;
  },

  getGenerationStatus: async (id: string): Promise<GenerationStatus> => {
    const { data } = await api.get(`/api/v1/buildings/${id}/generation-status`);
    return data;
  },

  cancelGeneration: async (id: string): Promise<void> => {
    await api.post(`/api/v1/buildings/${id}/cancel-generation`);
  },

  batchCancelGeneration: async (buildingIds: string[]): Promise<void> => {
    await api.post('/api/v1/buildings/batch-cancel-generation', { building_ids: buildingIds });
  },

  getTemplates: async (): Promise<AITemplate[]> => {
    const { data } = await api.get('/api/v1/buildings/ai/templates');
    return data;
  },

  getStyles: async (): Promise<ArchitecturalStyle[]> => {
    const { data } = await api.get('/api/v1/buildings/ai/styles');
    return data;
  },

  getEngines: async (): Promise<GenerationEngine[]> => {
    const { data } = await api.get('/api/v1/buildings/ai/engines');
    return data;
  },

  generatePreview: async (
    id: string,
    prompt: string,
    style?: string,
    sourceType = 'text',
    sourceImageUrl?: string,
  ): Promise<RenderPreview> => {
    const { data } = await api.post(`/api/v1/buildings/${id}/render-preview`, {
      prompt,
      style,
      source_type: sourceType,
      source_image_url: sourceImageUrl,
    });
    return data;
  },

  getRenderPreviews: async (id: string): Promise<RenderPreview[]> => {
    const { data } = await api.get(`/api/v1/buildings/${id}/render-previews`);
    return data;
  },
};

// =============================================================================
// Annotations
// =============================================================================

export interface Annotation {
  id: string;
  project_id: string;
  building_id?: string;
  author_id: string;
  text: string;
  position_x: number;
  position_y: number;
  position_z: number;
  resolved: boolean;
  created_at: string;
}

export const annotationsApi = {
  list: async (projectId: string, resolved?: boolean): Promise<Annotation[]> => {
    const params = resolved !== undefined ? `?resolved=${resolved}` : '';
    const { data } = await api.get(`/api/v1/annotations/projects/${projectId}/annotations${params}`);
    return data;
  },

  create: async (projectId: string, annotation: {
    text: string;
    building_id?: string;
    position_x: number;
    position_y: number;
    position_z: number;
  }): Promise<Annotation> => {
    const { data } = await api.post(`/api/v1/annotations/projects/${projectId}/annotations`, annotation);
    return data;
  },

  update: async (annotationId: string, update: { text?: string; resolved?: boolean }): Promise<Annotation> => {
    const { data } = await api.put(`/api/v1/annotations/${annotationId}`, update);
    return data;
  },

  delete: async (annotationId: string): Promise<void> => {
    await api.delete(`/api/v1/annotations/${annotationId}`);
  },
};

// =============================================================================
// Context (OSM)
// =============================================================================

export interface ContextBuilding {
  osm_id: number;
  name?: string;
  height: number;
  levels?: number;
  building_type: string;
  footprint: number[][]; // [[lon, lat], ...]
}

export interface ContextRoad {
  osm_id: number;
  name?: string;
  highway_type: string;
  width: number;
  coords: number[][]; // [[lon, lat], ...]
}

export const contextApi = {
  getBuildings: async (lat: number, lon: number, radius = 500): Promise<ContextBuilding[]> => {
    const { data } = await api.get(
      `/api/v1/context/buildings?lat=${lat}&lon=${lon}&radius=${radius}`
    );
    return data.buildings;
  },
  getRoads: async (lat: number, lon: number, radius = 500): Promise<ContextRoad[]> => {
    const { data } = await api.get(
      `/api/v1/context/roads?lat=${lat}&lon=${lon}&radius=${radius}`
    );
    return data.roads;
  },
};

// =============================================================================
// Sharing
// =============================================================================

export interface ProjectShareInfo {
  id: string;
  project_id: string;
  user_id?: string;
  email?: string;
  permission: string;
  is_public_link: boolean;
  invite_token?: string;
  created_at: string;
}

export interface PublicLinkInfo {
  token: string;
  url: string;
}

export const sharesApi = {
  getInvitation: async (token: string): Promise<{ project_name: string; email: string; permission: string; accepted: boolean }> => {
    const { data } = await api.get(`/api/v1/shares/invitations/${encodeURIComponent(token)}`);
    return data;
  },
  acceptInvitation: async (token: string): Promise<ProjectShareInfo> => {
    const { data } = await api.post(`/api/v1/shares/invitations/${encodeURIComponent(token)}/accept`);
    return data;
  },
  share: async (projectId: string, email: string, permission = 'viewer'): Promise<ProjectShareInfo> => {
    const { data } = await api.post(`/api/v1/shares/projects/${projectId}/shares`, {
      email,
      permission,
    });
    return data;
  },

  list: async (projectId: string): Promise<ProjectShareInfo[]> => {
    const { data } = await api.get(`/api/v1/shares/projects/${projectId}/shares`);
    return data;
  },

  revoke: async (projectId: string, shareId: string): Promise<void> => {
    await api.delete(`/api/v1/shares/projects/${projectId}/shares/${shareId}`);
  },

  createPublicLink: async (projectId: string): Promise<PublicLinkInfo> => {
    const { data } = await api.post(`/api/v1/shares/projects/${projectId}/shares/public-link`);
    return data;
  },

  revokePublicLink: async (projectId: string): Promise<void> => {
    await api.delete(`/api/v1/shares/projects/${projectId}/shares/public-link`);
  },

  getSharedProject: async (token: string): Promise<Project> => {
    const { data } = await api.get(`/api/v1/shares/shared/${token}`);
    return data;
  },

  listSharedWithMe: async (): Promise<ProjectShareInfo[]> => {
    const { data } = await api.get('/api/v1/shares/shared-with-me');
    return data;
  },
};

// =============================================================================
// Project versions (save a version, restore, save as copy)
// =============================================================================

export interface ProjectVersionInfo {
  id: string;
  project_id: string;
  name: string;
  note: string | null;
  kind: 'manual' | 'auto';
  created_by_name: string | null;
  zone_count: number;
  created_at: string | null;
}

export interface ProjectVersionList {
  versions: ProjectVersionInfo[];
  can_edit: boolean;
  can_delete: boolean;
}

export interface ProjectActivity {
  zones: { id: string; updated_at: string | null }[];
  details_revision?: number;
}

export const versionsApi = {
  list: async (projectId: string): Promise<ProjectVersionList> => {
    const { data } = await api.get(`/api/v1/projects/${projectId}/versions`);
    return data;
  },
  create: async (projectId: string, name: string, note?: string, kind: 'manual' | 'auto' = 'manual'): Promise<ProjectVersionInfo> => {
    const { data } = await api.post(`/api/v1/projects/${projectId}/versions`, { name, note: note || null, kind });
    return data;
  },
  restore: async (projectId: string, versionId: string): Promise<{ restored: ProjectVersionInfo; backup: ProjectVersionInfo; zone_count: number }> => {
    const { data } = await api.post(`/api/v1/projects/${projectId}/versions/${versionId}/restore`);
    return data;
  },
  remove: async (projectId: string, versionId: string): Promise<void> => {
    await api.delete(`/api/v1/projects/${projectId}/versions/${versionId}`);
  },
  copy: async (projectId: string, name?: string): Promise<{ id: string; name: string; zone_count: number }> => {
    const { data } = await api.post(`/api/v1/projects/${projectId}/copy`, { name: name || null });
    return data;
  },
  activity: async (projectId: string): Promise<ProjectActivity> => {
    const { data } = await api.get(`/api/v1/projects/${projectId}/activity`);
    return data;
  },
};

// =============================================================================
// Activity Feed
// =============================================================================

export interface ActivityEntry {
  id: string;
  action: string;
  details?: Record<string, unknown>;
  user_email?: string;
  user_name?: string;
  created_at: string;
}

export const activityApi = {
  list: async (projectId: string, limit = 20): Promise<ActivityEntry[]> => {
    const { data } = await api.get(`/api/v1/activity/projects/${projectId}/activity?limit=${limit}`);
    return data;
  },
};

// =============================================================================
// Site Zones
// =============================================================================

export interface ZoneMutationOptions {
  /** Scoped to undo/redo or a derived-data write, never a global UI flag. */
  skipHistory?: boolean;
}

function zoneHistoryConfig(options?: ZoneMutationOptions) {
  return options?.skipHistory ? { headers: { 'X-Skip-History': '1' } } : {};
}

export const siteZonesApi = {
  list: async (projectId: string): Promise<SiteZone[]> => {
    const { data } = await api.get(`/api/v1/site-zones/projects/${projectId}/zones`);
    return data;
  },

  create: async (projectId: string, zone: {
    client_request_id?: string;
    name?: string;
    zone_type: SiteZoneType;
    coordinates: number[][];
    color: string;
    properties?: SiteZoneProperties;
    sort_order?: number;
    is_active_boundary?: boolean;
  }, options?: ZoneMutationOptions): Promise<SiteZone> => {
    const { data } = await api.post(`/api/v1/site-zones/projects/${projectId}/zones`, zone, zoneHistoryConfig(options));
    return data;
  },

  update: async (zoneId: string, update: {
    expected_updated_at?: string;
    name?: string;
    zone_type?: SiteZoneType;
    coordinates?: number[][];
    color?: string;
    properties?: SiteZoneProperties;
    sort_order?: number;
  }, options?: ZoneMutationOptions): Promise<SiteZone> => {
    const { data } = await api.put(`/api/v1/site-zones/${zoneId}`, update, zoneHistoryConfig(options));
    return data;
  },

  delete: async (zoneId: string, expectedUpdatedAt?: string, options?: ZoneMutationOptions): Promise<void> => {
    await api.delete(`/api/v1/site-zones/${zoneId}`, {
      params: { expected_updated_at: expectedUpdatedAt }, ...zoneHistoryConfig(options),
    });
  },

  createBuildingFromZone: async (zoneId: string): Promise<Building> => {
    const { data } = await api.post(`/api/v1/site-zones/${zoneId}/create-building`);
    return data;
  },

  previewLayouts: async (zoneId: string): Promise<LayoutPreviewResponse> => {
    const { data } = await api.post(`/api/v1/site-zones/${zoneId}/preview-layouts`, {}, { timeout: 60000 });
    return data;
  },

  applyLayout: async (zoneId: string, optionIndex: number, layout: LayoutOption): Promise<Building> => {
    const { data } = await api.post(`/api/v1/site-zones/${zoneId}/apply-layout`, {
      option_index: optionIndex,
      layout: {
        buildings: layout.buildings,
        roads: layout.roads,
        green_spaces: layout.green_spaces,
        layout_strategy: layout.layout_strategy,
        reasoning: layout.reasoning,
        density_achieved: layout.density_achieved,
      },
    });
    return data;
  },

  generateAll: async (projectId: string): Promise<{ total_zones: number; buildings_created: number; generations_queued: number; queued_buildings?: { id: string; name: string }[] }> => {
    const { data } = await api.post(`/api/v1/site-zones/projects/${projectId}/generate-all`);
    return data;
  },

  fetchContext: async (zoneId: string): Promise<OSMContext> => {
    const { data } = await api.post(`/api/v1/site-zones/${zoneId}/fetch-context`, {}, { timeout: 35000 });
    return data;
  },

  regenerateLayout: async (zoneId: string, locked: LockedLayers): Promise<LayoutPreviewResponse> => {
    const { data } = await api.post(`/api/v1/site-zones/${zoneId}/regenerate-layout`, {
      locked_roads: locked.roads,
      locked_buildings: locked.buildings,
      locked_green_spaces: locked.green_spaces,
    }, { timeout: 60000 });
    return data;
  },

  renderLayoutPreview: async (zoneId: string, layout: LayoutOption): Promise<{ image_url: string; zone_id: string }> => {
    const { data } = await api.post(`/api/v1/site-zones/${zoneId}/render-layout-preview`, { layout }, { timeout: 60000 });
    return { ...data, image_url: resolveApiFileUrl(data.image_url) };
  },

  renderSitePreview: async (
    boundaryZoneId: string,
    optionIndex: number,
    zoneLayouts: Record<string, LayoutOption>,
    mapScreenshots?: { satellite: string; withZones: string },
    zoneMeta?: Record<string, { color: string; name: string; zone_type: string }>,
  ): Promise<{ image_url: string; zone_id: string; option_index: number }> => {
    const { data } = await api.post(
      `/api/v1/site-zones/${boundaryZoneId}/render-site-preview`,
      {
        option_index: optionIndex,
        zone_layouts: zoneLayouts,
        ...(mapScreenshots && {
          map_screenshot_satellite: mapScreenshots.satellite,
          map_screenshot_with_zones: mapScreenshots.withZones,
        }),
        ...(zoneMeta && { zone_meta: zoneMeta }),
      },
      { timeout: 240000 },
    );
    return { ...data, image_url: resolveApiFileUrl(data.image_url) };
  },

  getBoundaryAnalysis: async (zoneId: string): Promise<BoundaryAnalysisResponse> => {
    const { data } = await api.get(`/api/v1/site-zones/${zoneId}/boundary-analysis`);
    return data;
  },

  saveLayout: async (zoneId: string, layout: LayoutOption): Promise<{ status: string; zone_id: string; buildings_updated: number; buildings_created: number; buildings_deleted: number }> => {
    const { data } = await api.put(`/api/v1/site-zones/${zoneId}/save-layout`, { layout });
    return data;
  },

  generateForBoundary: async (projectId: string, boundaryZoneId: string): Promise<{ total_zones: number; buildings_created: number; generations_queued: number; queued_buildings?: { id: string; name: string }[] }> => {
    const { data } = await api.post(`/api/v1/site-zones/projects/${projectId}/generate-all?boundary_zone_id=${boundaryZoneId}`);
    return data;
  },

  generateSiteMassing: async (projectId: string): Promise<SiteMassingResponse> => {
    const { data } = await api.post(`/api/v1/site-zones/projects/${projectId}/generate-site-massing`, {}, { timeout: 90000 });
    return data;
  },
};

// =============================================================================
// Shapefile Import
// =============================================================================

export interface ShapefileFeature {
  coordinates: number[][];            // [[lng, lat], ...] reprojected to EPSG:4326
  zone_type: string;                  // backend default; validated against ZONE_TYPE_CONFIG client-side
  properties: Record<string, unknown>; // attributes carried over from the .dbf
}

export interface ParseShapefileResponse {
  feature_count: number;
  skipped_count: number;
  detected_crs: string;
  warnings: string[];
  features: ShapefileFeature[];
}

export const shapefilesApi = {
  /** Upload a zipped shapefile; backend parses + reprojects to lon/lat. Stateless. */
  parse: async (file: File): Promise<ParseShapefileResponse> => {
    const formData = new FormData();
    formData.append('file', file);
    const { data } = await api.post('/api/v1/shapefiles/parse', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120000,
    });
    return data;
  },
};


// =============================================================================
// Zone History / Version Control
// =============================================================================

export const zoneHistoryApi = {
  list: async (projectId: string, params?: { limit?: number; offset?: number; zone_id?: string }): Promise<ZoneHistoryListResponse> => {
    const { data } = await api.get(`/api/v1/site-zones/projects/${projectId}/history`, { params });
    return data;
  },

  get: async (historyId: string): Promise<ZoneHistoryEntry> => {
    const { data } = await api.get(`/api/v1/site-zones/history/${historyId}`);
    return data;
  },

  revert: async (historyId: string): Promise<SiteZone> => {
    const { data } = await api.post(`/api/v1/site-zones/history/${historyId}/revert`);
    return data;
  },

  restoreSnapshot: async (
    projectId: string,
    zoneId: string,
    snapshot: SiteZone | null,
  ): Promise<ZoneSnapshotRestoreResponse> => {
    const { data } = await api.post(`/api/v1/site-zones/projects/${projectId}/restore-snapshot`, {
      zone_id: zoneId,
      snapshot,
    });
    return data;
  },
};


// =============================================================================
// 2D Master Plan Generator
// =============================================================================

function normalizeMasterPlan2DOption(option: MasterPlan2DOption): MasterPlan2DOption {
  return {
    ...option,
    preview_url: resolveApiFileUrl(option.preview_url),
    preview_png_url: resolveApiFileUrl(option.preview_png_url || option.preview_url),
    full_png_url: option.full_png_url ? resolveApiFileUrl(option.full_png_url) : undefined,
    svg_url: option.svg_url ? resolveApiFileUrl(option.svg_url) : undefined,
    plan_preview_png_url: option.plan_preview_png_url ? resolveApiFileUrl(option.plan_preview_png_url) : undefined,
    plan_full_png_url: option.plan_full_png_url ? resolveApiFileUrl(option.plan_full_png_url) : undefined,
    plan_svg_url: option.plan_svg_url ? resolveApiFileUrl(option.plan_svg_url) : undefined,
    debug_png_url: option.debug_png_url ? resolveApiFileUrl(option.debug_png_url) : undefined,
  };
}

function normalizeMasterPlan2DResponse(response: MasterPlan2DGenerateResponse): MasterPlan2DGenerateResponse {
  return {
    ...response,
    options: response.options.map(normalizeMasterPlan2DOption),
  };
}

export const masterPlan2DApi = {
  list: async (projectId: string): Promise<MasterPlan2DOption[]> => {
    const { data } = await api.get(`/api/v1/master-plan-2d/projects/${projectId}/options`);
    return data.map(normalizeMasterPlan2DOption);
  },

  generate: async (projectId: string, request: MasterPlan2DGenerateRequest): Promise<MasterPlan2DGenerateResponse> => {
    const { data } = await api.post(`/api/v1/master-plan-2d/projects/${projectId}/generate`, request, { timeout: 240000 });
    return normalizeMasterPlan2DResponse(data);
  },

  regenerate: async (projectId: string, request: MasterPlan2DGenerateRequest): Promise<MasterPlan2DGenerateResponse> => {
    const { data } = await api.post(`/api/v1/master-plan-2d/projects/${projectId}/regenerate`, request, { timeout: 240000 });
    return normalizeMasterPlan2DResponse(data);
  },

  select: async (optionId: string): Promise<MasterPlan2DSelectResponse> => {
    const { data } = await api.post(`/api/v1/master-plan-2d/options/${optionId}/select`);
    return data;
  },

  export: async (optionId: string, width = 4200): Promise<MasterPlan2DExportResponse> => {
    const { data } = await api.get(`/api/v1/master-plan-2d/options/${optionId}/export?width=${width}`);
    return {
      ...data,
      preview_png_url: data.preview_png_url ? resolveApiFileUrl(data.preview_png_url) : undefined,
      full_png_url: data.full_png_url ? resolveApiFileUrl(data.full_png_url) : undefined,
      svg_url: data.svg_url ? resolveApiFileUrl(data.svg_url) : undefined,
      plan_preview_png_url: data.plan_preview_png_url ? resolveApiFileUrl(data.plan_preview_png_url) : undefined,
      plan_full_png_url: data.plan_full_png_url ? resolveApiFileUrl(data.plan_full_png_url) : undefined,
      plan_svg_url: data.plan_svg_url ? resolveApiFileUrl(data.plan_svg_url) : undefined,
      debug_png_url: data.debug_png_url ? resolveApiFileUrl(data.debug_png_url) : undefined,
    };
  },

  generate3D: async (optionId: string, request: MasterPlan3DGenerateRequest): Promise<MasterPlan3DGenerateResponse> => {
    const { data } = await api.post(`/api/v1/master-plan-2d/options/${optionId}/generate-3d`, request, { timeout: 120000 });
    return data;
  },
};
// =============================================================================
// Admin
// =============================================================================

export interface AdminUser {
  id: string;
  email: string;
  full_name?: string;
  role: string;
  is_active: boolean;
  created_at: string;
  last_login_at?: string;
  project_count: number;
  render_credits: number;
  /** Set by the backend when a promotion succeeded but the welcome email failed to send. */
  _email_failed?: boolean;
}

export interface AdminUserUpdate {
  role?: string;
  is_active?: boolean;
  full_name?: string;
}

export interface AdminDashboardStats {
  total_users: number;
  active_users: number;
  total_projects: number;
  total_buildings: number;
  total_documents: number;
  users_by_role: Record<string, number>;
  projects_by_status: Record<string, number>;
}

export interface AdminBuilding {
  id: string;
  name?: string;
  project_id: string;
  project_name: string;
  owner_email: string;
  generation_status?: string;
  generation_engine?: string;
  architectural_style?: string;
  model_url?: string;
  preview_url?: string;
  generation_prompt?: string;
  created_at: string;
}

export interface AdminProject {
  id: string;
  name: string;
  description?: string;
  status: string;
  created_at: string;
  updated_at: string;
  owner_id: string;
  owner_email: string;
  owner_name?: string;
  building_count: number;
}

export interface RenderAuditLog {
  id: string;
  user_email: string;
  project_id?: string | null;
  project_name?: string | null;
  model: string;
  tokens_spent: number;
  input_image_url?: string;
  output_image_url?: string;
  input_thumbnail_url?: string;
  output_thumbnail_url?: string;
  prompt_preview?: string;
  created_at: string;
}

export interface RenderLogStats {
  total_renders: number;
  storage_bytes: number | null;
  storage_mb: number | null;
  storage_gb: number | null;
  storage_limit_gb: number;
  oldest_render?: string;
}

export const adminApi = {
  getStats: async (): Promise<AdminDashboardStats> => {
    const { data } = await api.get('/api/v1/admin/stats');
    return data;
  },

  listUsers: async (params?: {
    skip?: number;
    limit?: number;
    search?: string;
    role?: string;
  }): Promise<AdminUser[]> => {
    const { data } = await api.get('/api/v1/admin/users', { params });
    return data;
  },

  updateUser: async (userId: string, update: AdminUserUpdate): Promise<AdminUser> => {
    const { data } = await api.put(`/api/v1/admin/users/${userId}`, update);
    return data;
  },

  confirmRoleChange: async (token: string): Promise<AdminUser> => {
    const { data } = await api.post('/api/v1/admin/confirm-role-change', { token });
    return data;
  },

  deleteUser: async (userId: string): Promise<void> => {
    await api.delete(`/api/v1/admin/users/${userId}`);
  },

  updateTokens: async (userId: string, amount: number, mode: 'add' | 'set' = 'add'): Promise<AdminUser> => {
    const { data } = await api.post(`/api/v1/admin/users/${userId}/tokens`, { amount, mode });
    return data;
  },

  renderLogStats: async (): Promise<RenderLogStats> => {
    const { data } = await api.get('/api/v1/admin/render-logs/stats');
    return data;
  },

  listRenderLogs: async (params?: { skip?: number; limit?: number; user_email?: string }): Promise<RenderAuditLog[]> => {
    const { data } = await api.get('/api/v1/admin/render-logs', { params });
    return data;
  },

  deleteRenderLogs: async (ids: string[]): Promise<void> => {
    await api.delete('/api/v1/admin/render-logs', { params: { ids } });
  },

  listAllBuildings: async (params?: {
    skip?: number;
    limit?: number;
    search?: string;
    status?: string;
    engine?: string;
  }): Promise<AdminBuilding[]> => {
    const { data } = await api.get('/api/v1/admin/buildings', { params });
    return data;
  },

  backfillThumbnails: async (): Promise<{ status: string; queued: number }> => {
    const { data } = await api.post('/api/v1/admin/buildings/backfill-thumbnails');
    return data;
  },

  uploadBuildingThumbnail: async (buildingId: string, imageBlob: Blob): Promise<{ status: string; preview_url: string }> => {
    const form = new FormData();
    form.append('file', imageBlob, 'thumbnail.png');
    const { data } = await api.post(`/api/v1/admin/buildings/${buildingId}/upload-thumbnail`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 30000,
    });
    return data;
  },

  assignArchetype: async (
    buildingId: string,
    archetypeId: string,
    categoryId: string,
  ): Promise<{ status: string; building_id: string; archetype_id: string; category_id: string }> => {
    const { data } = await api.put(
      `/api/v1/admin/buildings/${buildingId}/assign-archetype`,
      null,
      { params: { archetype_id: archetypeId, category_id: categoryId } },
    );
    return data;
  },

  listAllProjects: async (params?: {
    skip?: number;
    limit?: number;
    search?: string;
    status?: string;
  }): Promise<AdminProject[]> => {
    const { data } = await api.get('/api/v1/admin/projects', { params });
    return data;
  },
};

// =============================================================================
// Cofounder Analytics
// =============================================================================

export interface TimeSeriesPoint {
  period: string;
  count: number;
}

export interface TimeSeriesResponse {
  data: TimeSeriesPoint[];
  total_in_range: number;
  range: string;
  granularity: string;
}

export interface CreationTrendsResponse {
  projects: TimeSeriesPoint[];
  buildings: TimeSeriesPoint[];
  range: string;
  granularity: string;
}

export interface GenerationStatsResponse {
  by_engine: Record<string, Record<string, number>>;
  total_generations: number;
  success_rate: number;
  range: string;
}

export interface PlatformHealthResponse {
  api: {
    total_requests: number;
    uptime_seconds: number;
    avg_response_ms: number;
    p95_response_ms: number;
    recent_samples: number;
  };
  queue: {
    active: number;
    reserved: number;
    scheduled: number;
    available: boolean;
  };
  documents: Record<string, number>;
}

export interface TopUserEntry {
  id: string;
  email: string;
  full_name?: string;
  role: string;
  project_count: number;
  building_count: number;
  document_count: number;
  total_activity: number;
}

export interface TopUsersResponse {
  users: TopUserEntry[];
  range: string;
}

export interface ProviderBalance {
  provider: string;
  balance?: number;
  frozen?: number;
  unit?: string;
  configured: boolean;
  error?: string;
}

export interface AnthropicTokenUsage {
  total_input_tokens: number;
  total_output_tokens: number;
  total_calls: number;
  configured: boolean;
}

export interface GeminiTokenUsage {
  total_input_tokens: number;
  total_output_tokens: number;
  total_calls: number;
  configured: boolean;
}

export interface ServiceStatus {
  provider: string;
  configured: boolean;
  description: string;
}

export interface ApiBalanceResponse {
  meshy: ProviderBalance;
  tripo: ProviderBalance;
  stability: ProviderBalance;
  anthropic: AnthropicTokenUsage;
  gemini: GeminiTokenUsage;
  services: ServiceStatus[];
}

export interface OperationBreakdown {
  operation: string;
  total_credits: number;
  call_count: number;
  success_rate: number;
}

export interface ApiUsageByProvider {
  provider: string;
  total_credits: number;
  total_calls: number;
  success_rate: number;
  by_operation: OperationBreakdown[];
}

export interface DailyUsage {
  date: string;
  provider: string;
  credits: number;
  calls: number;
}

export interface ApiUsageResponse {
  providers: ApiUsageByProvider[];
  daily: DailyUsage[];
  range: string;
}

export const analyticsApi = {
  getUserGrowth: async (range = '30d'): Promise<TimeSeriesResponse> => {
    const { data } = await api.get('/api/v1/analytics/user-growth', { params: { range } });
    return data;
  },

  getActiveUsers: async (range = '30d'): Promise<TimeSeriesResponse> => {
    const { data } = await api.get('/api/v1/analytics/active-users', { params: { range } });
    return data;
  },

  getCreationTrends: async (range = '30d'): Promise<CreationTrendsResponse> => {
    const { data } = await api.get('/api/v1/analytics/creation-trends', { params: { range } });
    return data;
  },

  getGenerationStats: async (range = '30d'): Promise<GenerationStatsResponse> => {
    const { data } = await api.get('/api/v1/analytics/generation-stats', { params: { range } });
    return data;
  },

  getPlatformHealth: async (): Promise<PlatformHealthResponse> => {
    const { data } = await api.get('/api/v1/analytics/platform-health');
    return data;
  },

  getTopUsers: async (range = '30d'): Promise<TopUsersResponse> => {
    const { data } = await api.get('/api/v1/analytics/top-users', { params: { range } });
    return data;
  },

  getApiBalances: async (): Promise<ApiBalanceResponse> => {
    const { data } = await api.get('/api/v1/analytics/api-balances');
    return data;
  },

  getApiUsage: async (range = '30d'): Promise<ApiUsageResponse> => {
    const { data } = await api.get('/api/v1/analytics/api-usage', { params: { range } });
    return data;
  },
};

// =============================================================================
// Platform Settings (Cofounder)
// =============================================================================

export interface PlatformSettings {
  layout_ai_provider: string;
  claude_configured: boolean;
  gemini_configured: boolean;
  openai_configured: boolean;
}

export const settingsApi = {
  getPlatformSettings: async (): Promise<PlatformSettings> => {
    const { data } = await api.get('/api/v1/settings/platform-settings');
    return data;
  },

  updatePlatformSettings: async (update: { layout_ai_provider?: string }): Promise<PlatformSettings> => {
    const { data } = await api.put('/api/v1/settings/platform-settings', update);
    return data;
  },
};

// =============================================================================
// Model Library
// =============================================================================

export interface UserGeneratedBuilding {
  id: string; project_id: string; name: string; preview_url: string | null;
  model_url: string; floor_count: number | null; height_meters: number;
  width_m: number; depth_m: number; size_estimated: boolean;
  source_kind?: 'generated' | 'imported_glb';
  studio_design?: import('@/features/designCreator/design').BuildingPlan;
}

export const modelLibraryApi = {
  importGlb: async (projectId: string, file: File, name: string, units: string, targetHeight?: number, design?: UserGeneratedBuilding['studio_design']): Promise<UserGeneratedBuilding> => {
    const body = new FormData();
    body.append('file', file); body.append('name', name); body.append('units', units);
    if (targetHeight !== undefined) body.append('target_height_m', String(targetHeight));
    if (design) body.append('studio_design', JSON.stringify(design));
    const { data } = await api.post(`/api/v1/model-library/projects/${projectId}/import-glb`, body,
      { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120_000 });
    return data;
  },
  userGenerated: async (): Promise<UserGeneratedBuilding[]> => {
    const { data } = await api.get('/api/v1/model-library/user-generated');
    return data;
  },
  list: async (params?: {
    category?: string;
    search?: string;
    include_public?: boolean;
  }): Promise<ModelLibraryEntry[]> => {
    const { data } = await api.get('/api/v1/model-library/items', { params });
    return data;
  },

  get: async (itemId: string): Promise<ModelLibraryEntry> => {
    const { data } = await api.get(`/api/v1/model-library/items/${itemId}`);
    return data;
  },

  saveFromBuilding: async (
    buildingId: string,
    name: string,
    description?: string,
    category = 'other',
    tags: string[] = [],
  ): Promise<ModelLibraryEntry> => {
    const { data } = await api.post(`/api/v1/model-library/buildings/${buildingId}/save`, {
      name,
      description,
      category,
      tags,
    });
    return data;
  },

  applyToBuilding: async (itemId: string, buildingId: string): Promise<{
    status: string;
    building_id: string;
    model_url: string;
    library_item_id: string;
  }> => {
    const { data } = await api.post(`/api/v1/model-library/items/${itemId}/apply`, {
      building_id: buildingId,
    });
    return data;
  },

  update: async (itemId: string, update: {
    name?: string;
    description?: string;
    category?: string;
    tags?: string[];
    is_public?: boolean;
  }): Promise<ModelLibraryEntry> => {
    const { data } = await api.put(`/api/v1/model-library/items/${itemId}`, null, { params: update });
    return data;
  },

  delete: async (itemId: string): Promise<void> => {
    await api.delete(`/api/v1/model-library/items/${itemId}`);
  },

  bulkImport: async (): Promise<{ status: string; imported: number; skipped: number; total_buildings_with_models: number }> => {
    const { data } = await api.post('/api/v1/model-library/bulk-import', {}, { timeout: 120000 });
    return data;
  },

  /** Get building preview thumbnails grouped by archetype ID. */
  archetypePreviews: async (): Promise<Record<string, Array<{ id: string; name: string; preview_url: string; model_url: string; project_id?: string }>>> => {
    const { data } = await api.get('/api/v1/model-library/archetype-previews');
    return data;
  },
};

export const rendersApi = {
  imageModels: async (): Promise<ImageModelAvailability> => {
    const { data } = await api.get('/api/v1/render/image-models', { timeout: 10000 });
    return data;
  },
  generateEdit: async (request: {
    image_base64: string;
    mask_base64: string;
    prompt: string;
    previous_render_base64?: string;
    archetype_images?: Array<{
      image_base64: string;
      label: string;
      zone_color?: string;
    }>;
    project_id?: string;
    seed?: number;
    model?: string;
    image_quality?: 'auto' | 'low' | 'medium' | 'high';
  }): Promise<{ image_base64: string; seed?: number; model?: string }> => {
    const { data } = await api.post('/api/v1/render/generate', request, { timeout: 300000 });
    return data;
  },

  /** Isolated current-camera refinement for an already compiled 3D scene.
   * This endpoint never routes through the Classic colored-zone renderer. */
  generateDirect3D: async (request: {
    model?: PaidImageModel;
    control_bundle_version: 2;
    park_access_snapshot?: import('@/components/viewer/globe/parkAccessConnections').ParkAccessSnapshot;
    shared_ground_snapshot?: import('@/components/viewer/globe/sharedSiteGround').SharedSiteGroundSnapshot;
    beauty_image_base64: string;
    proposal_mask_base64: string;
    prompt: string;
    style: string;
    /** Direct v2 never requests the legacy source_anchored path. */
    presentation_mode: 'scene' | 'reproject';
    add_people?: boolean;
    add_vehicles?: boolean;
    /** 'street' = eye-level capture; server is review-first and skips the
     *  aerial lower-frame-context gate. Defaults to 'aerial'. */
    view_mode?: 'aerial' | 'street';
    street_view_context?: { latitude: number; longitude: number; heading: number };
    /** Authored archetype artwork (facade sheets, catalogue cards) the
     *  provider applies to the named buildings. Max 8. */
    archetype_references?: Array<{ image_base64: string; label: string; zone_ids?: string[] }>;
    object_id_image_base64: string;
    object_id_manifest: Record<string, 'ground' | 'landscape' | 'street' | 'park' | 'building'>;
    instance_id_image_base64: string;
    instance_id_manifest: Record<string, {
      instance_id: string;
      semantic_class: 'ground' | 'landscape' | 'street' | 'park' | 'building';
      zone_id?: string;
      building_id?: string;
      source_zone_ids?: string[];
      junction_topology?: import('@/components/viewer/globe/direct3dCapture').Direct3DJunctionTopology;
    }>;
    depth_image_base64: string;
    normal_image_base64: string;
    material_id_image_base64: string;
    material_id_manifest: Record<string, {
      material_id: string;
      label: string;
      semantic_class: 'ground' | 'landscape' | 'street' | 'park' | 'building';
      material_family_id?: string;
      source_specific: boolean;
    }>;
    camera: {
      projection: 'perspective' | 'orthographic' | 'other';
      projection_matrix: number[];
      matrix_world: number[];
      position: [number, number, number];
      quaternion: [number, number, number, number];
      near?: number;
      far?: number;
      fov?: number;
      aspect?: number;
      zoom?: number;
    };
    fidelity_policy: 'precise' | 'balanced' | 'expressive';
    capture: {
      width: number;
      height: number;
      proposal_coverage: number;
    };
    project_id: string;
    details_revision?: number;
    community_3d_claims: Array<{
      zone_id: string;
      source_hash: string;
      representation_hash: string;
      building_id?: string;
    }>;
    authored_surface_claims?: Array<{ zone_id: string; source_hash: string }>;
    residual_landscape_claim?: {
      boundary_id: string;
      source_hash: string;
    };
  }): Promise<{
    image_base64: string;
    provider_image_base64?: string | null;
    model: PaidImageModel;
    outcome: 'accepted' | 'review_required';
    warnings: string[];
    capture_fingerprint: string;
    output_fingerprint: string;
    saved_render?: SavedRender | null;
    provider_original_render?: SavedRender | null;
    diagnostics: {
      control_bundle_version?: 1 | 2;
      /** Optional so saved/legacy source-anchored responses remain readable. */
      processing_mode?: 'source_anchored' | 'scene' | 'reproject';
      street_view_context?: { pano_date?: string | null; offset_m: number } | null;
      view_lock?: 'source_pixel_locked' | 'camera_registered' | 'not_applicable_layout_guided';
      context_restyled?: boolean;
      provider_first?: boolean;
      provider_spatial_pixels_retained?: boolean;
      fidelity_policy?: 'precise' | 'balanced' | 'expressive';
      instance_id_attached?: boolean;
      depth_attached?: boolean;
      normal_attached?: boolean;
      material_id_attached?: boolean;
      material_count?: number;
      camera_attached?: boolean;
      instance_count?: number;
      provider_raw_instance_source_presence?: {
        passed: boolean;
        evaluated_instance_count?: number;
        weakest_instance_recall?: number | null;
        missing_instance_ids?: string[];
      } | null;
      provider_raw_unsupported_structure?: {
        passed: boolean;
        largest_component_pixels?: number;
        largest_component_bbox_fraction?: number;
        proposal_component_count?: number;
        context_component_count?: number;
      } | null;
      returned_safety_strategy?:
        | 'source_envelope'
        | 'source_envelope_all_authored_interiors'
        | 'source_envelope_building_interiors'
        | 'provider_full_scene'
        | 'provider_full_scene_local_repairs'
        | 'global_tone_with_safe_building_interiors'
        | 'global_tone_only'
        | 'authoritative_source'
        | null;
      local_repair_coverage?: number | null;
      maximum_local_repair_coverage?: number | null;
      instance_source_presence?: {
        passed: boolean;
        evaluated_instance_count?: number;
        weakest_instance_recall?: number | null;
        missing_instance_ids?: string[];
      } | null;
      unsupported_structure?: {
        passed: boolean;
        largest_component_pixels?: number;
        largest_component_bbox_fraction?: number;
        proposal_component_count?: number;
        context_component_count?: number;
      } | null;
      server_inventory?: Record<string, number> | null;
      source_width: number;
      source_height: number;
      normalized_width: number;
      normalized_height: number;
      proposal_coverage: number;
      context_coverage: number;
      object_id_attached: boolean;
      object_id_coverage?: number | null;
      object_id_proposal_recall?: number | null;
      object_id_proposal_iou?: number | null;
      minimum_object_id_proposal_recall?: number | null;
      minimum_object_id_proposal_iou?: number | null;
      scene_lower_context_coverage?: number | null;
      minimum_scene_lower_context_coverage?: number | null;
      structural_edge_guide_attached: boolean;
      finish_fusion?: {
        method: 'source-geometry-multiscale-source-phase-detail-v2';
        sigma_px: number;
        rgb_delta_clip: number;
        default_strength: number;
        role_strengths: Record<'ground' | 'landscape' | 'street' | 'park' | 'building', number>;
        detail_fine_sigma_px: number;
        detail_medium_sigma_px: number;
        detail_correction_clip: number;
        detail_role_gain_caps: Record<string, { fine: number; medium: number }>;
        microtexture_sigma_px: number;
        microtexture_correction_clip: number;
        microtexture_role_gain_caps: Record<string, number>;
        provider_high_frequency_phase_transferred: false;
        safe_microtexture_coverage: number;
        source_detail_correlation?: number | null;
        source_texture_p75?: number | null;
        fused_texture_p75?: number | null;
        texture_gain?: number | null;
        role_metrics: Record<string, {
          detail_fine_gain: number;
          detail_medium_gain: number;
          microtexture_gain: number;
          safe_microtexture_pixels: number;
          safe_microtexture_coverage: number;
          source_texture_p75?: number | null;
          fused_texture_p75?: number | null;
          texture_gain?: number | null;
          source_detail_correlation?: number | null;
        }>;
      } | null;
      provider_raw_structural_edge_fidelity?: {
        passed: boolean;
        beauty_edge_recall: number;
        coarse_edge_recall: number;
        semantic_edge_recall?: number | null;
        semantic_component_min_recall?: number | null;
        building_internal_edge_recall?: number | null;
      } | null;
      macro_design_fidelity?: {
        passed: boolean;
        tolerance_px: number;
        silhouette_edge_pixels: number;
        silhouette_edge_recall?: number | null;
        coarse_edge_pixels: number;
        coarse_edge_recall: number;
        semantic_edge_pixels: number;
        semantic_edge_recall?: number | null;
        evaluated_component_count: number;
        semantic_component_min_recall?: number | null;
        reference_edge_p90_distance_px: number;
        candidate_coarse_edge_pixels?: number | null;
        candidate_coarse_edge_precision?: number | null;
        candidate_coarse_edge_density_ratio?: number | null;
        minimum_silhouette_edge_recall?: number | null;
        minimum_coarse_edge_recall?: number | null;
        minimum_semantic_edge_recall?: number | null;
        minimum_semantic_component_recall?: number | null;
        maximum_reference_edge_p90_distance_px?: number | null;
        minimum_candidate_coarse_edge_precision?: number | null;
        maximum_candidate_coarse_edge_density_ratio?: number | null;
        building_internal_edges_required: false;
      } | null;
      visual_change?: {
        passed: true;
        whole_frame_mean_absolute_delta: number;
        proposal_mean_absolute_delta: number;
        proposal_detail_delta_p75: number;
        proposal_photometric_residual_p95: number;
        novel_detail_edge_coverage: number;
        context_mean_absolute_delta?: number | null;
        context_photometric_residual_p95?: number | null;
        context_detail_delta_p75?: number | null;
        context_pixel_count?: number | null;
        context_frame_top_fraction?: number | null;
        minimum_whole_frame_mean_absolute_delta?: number | null;
        minimum_proposal_mean_absolute_delta: number;
        minimum_proposal_detail_delta_p75: number;
        minimum_proposal_photometric_residual_p95: number;
        minimum_novel_detail_edge_coverage: number;
        minimum_context_mean_absolute_delta?: number | null;
        minimum_context_photometric_residual_p95?: number | null;
        minimum_context_detail_delta_p75?: number | null;
        context_change_required: true;
        color_grade_only_rejected: true;
      } | null;
      reproject_output_sanity?: {
        passed: true;
        whole_frame_mean_absolute_delta: number;
        luminance_standard_deviation: number;
        luminance_dynamic_range_p90: number;
        structural_edge_coverage: number;
        occupied_edge_cells: number;
        significant_edge_component_count: number;
        required_edge_component_count: number;
        minimum_whole_frame_mean_absolute_delta: number;
        minimum_luminance_standard_deviation: number;
        minimum_luminance_dynamic_range_p90: number;
        minimum_structural_edge_coverage: number;
        maximum_structural_edge_coverage: number;
        minimum_occupied_edge_cells: number;
        semantic_inventory_proxy_only: true;
      } | null;
      structural_edge_fidelity?: {
        passed: true;
        tolerance_px: number;
        reference_edge_pixels: number;
        candidate_edge_pixels: number;
        beauty_edge_recall: number;
        coarse_edge_pixels: number;
        coarse_edge_recall: number;
        semantic_edge_pixels: number;
        semantic_edge_recall?: number | null;
        semantic_component_min_recall?: number | null;
        building_internal_edge_pixels: number;
        building_internal_edge_recall?: number | null;
        reference_edge_p90_distance_px: number;
      } | null;
      registration?: {
        method: 'identity' | 'ecc-euclidean';
        score: number;
        score_metric?: 'luminance-correlation' | 'bidirectional-structural-edge-recall';
        photometric_score?: number | null;
        structural_context_score?: number | null;
        translation_x_px: number;
        translation_y_px: number;
        translation_norm_px?: number | null;
        rotation_degrees: number;
        maximum_translation_norm_px?: number | null;
        maximum_abs_rotation_degrees?: number | null;
      } | null;
      exterior_pixel_count?: number | null;
      exterior_max_channel_delta?: number | null;
      inward_feather_px?: number | null;
      mask_retry_used: false;
    };
  }> => {
    return direct3DAttempts.generate(request);
  },

  save: async (projectId: string, render: {
    image_base64: string;
    prompt: string;
    style?: string;
    seed?: number;
    model?: string;
    image_quality?: 'auto' | 'low' | 'medium' | 'high';
  }): Promise<SavedRender> => {
    const { data } = await api.post(`/api/v1/render/projects/${projectId}/save`, render, { timeout: 30000 });
    return normalizeSavedRender(data);
  },

  list: async (projectId: string, signal?: AbortSignal): Promise<SavedRender[]> => {
    const { data } = await api.get(`/api/v1/render/projects/${projectId}/renders`, { signal });
    return data.map(normalizeSavedRender);
  },

  delete: async (projectId: string, renderId: string): Promise<void> => {
    await api.delete(`/api/v1/render/projects/${projectId}/renders/${renderId}`);
  },
};

/** Bounded Video Render pilot. Generate calls are never retried by the client;
 * the server persists idempotency and the bounded run ledger before starting. */
export const renderAnimationApi = {
  preflight: async (request: { project_id: string; source_render_id: string }): Promise<import('@/components/viewer/AnimateRenderButton').AnimationPreflight> => {
    const { data } = await api.post('/api/v1/video/animate/preflight', request, { timeout: 30000 });
    return data;
  },
  generate: async (request: { project_id: string; source_render_id: string; request_id: string; confirm_paid_submission: true; scene_direction?: string }): Promise<import('@/components/viewer/VideoGeneratePanel').VideoAttempt> => {
    const { data } = await api.post('/api/v1/video/animate', request, { timeout: 180000 });
    return data;
  },
  recover: async (projectId: string, attemptId: string): Promise<import('@/components/viewer/VideoGeneratePanel').VideoAttempt> => {
    const { data } = await api.post(`/api/v1/video/projects/${projectId}/animations/${attemptId}/recover`, {}, { timeout: 240000 });
    return data;
  },
};

export const videoRenderApi = {
  preflight: async (request: unknown): Promise<unknown> => {
    const { data } = await api.post('/api/v1/video/preflight', request, { timeout: 30000 });
    return data;
  },

  generate: async (request: unknown): Promise<unknown> => {
    const isGpuDetail = Boolean(
      request
      && typeof request === 'object'
      && 'provider' in request
      && request.provider === 'internal_enhance'
      && 'internal_enhance_quality' in request
      && request.internal_enhance_quality === 'gpu_detail',
    );
    const { data } = await api.post('/api/v1/video/generate', request, {
      timeout: isGpuDetail ? 1_500_000 : 720_000,
    });
    return data;
  },

  list: async (projectId: string): Promise<unknown> => {
    const { data } = await api.get(`/api/v1/video/projects/${projectId}`);
    return data;
  },

  backfillFidelity: async (projectId: string): Promise<unknown> => {
    const { data } = await api.post('/api/v1/video/fidelity/backfill', { project_id: projectId }, { timeout: 120000 });
    return data;
  },

  setBenchmark: async (projectId: string, attemptId: string): Promise<unknown> => {
    const { data } = await api.post('/api/v1/video/benchmark', {
      project_id: projectId,
      attempt_id: attemptId,
    });
    return data;
  },
};

export const elevationApi = {
  get: async (
    lat: number,
    lng: number,
  ): Promise<{ elevation: number; ellipsoidal_height: number; resolution: number }> => {
    const { data } = await api.get('/api/v1/elevation', {
      params: { lat, lng },
    });
    return data;
  },

  /** Bare-earth ellipsoidal heights for many [lng, lat] points, in order. */
  getBatch: async (points: number[][]): Promise<number[]> => {
    const { data } = await api.post('/api/v1/elevation/batch', { points }, { timeout: 30000 });
    return data.elevations;
  },
};

// ---------------------------------------------------------------------------
// Beta Feedback
// ---------------------------------------------------------------------------

export interface FeedbackItem {
  id: string;
  author_id: string;
  author_email?: string;
  author_name?: string;
  category: string;
  text: string;
  page_url?: string;
  status: string;
  admin_notes?: string;
  created_at: string;
}

export interface FeedbackCounts {
  open: number;
  reviewed: number;
  resolved: number;
  dismissed: number;
  total: number;
}

export const feedbackApi = {
  submit: async (body: { category: string; text: string; page_url?: string }): Promise<FeedbackItem> => {
    const { data } = await api.post('/api/v1/feedback', body);
    return data;
  },

  mine: async (): Promise<FeedbackItem[]> => {
    const { data } = await api.get('/api/v1/feedback/mine');
    return data;
  },

  inbox: async (params?: { status_filter?: string; category?: string; limit?: number; skip?: number }): Promise<FeedbackItem[]> => {
    const { data } = await api.get('/api/v1/feedback/inbox', { params });
    return data;
  },

  counts: async (): Promise<FeedbackCounts> => {
    const { data } = await api.get('/api/v1/feedback/inbox/counts');
    return data;
  },

  update: async (feedbackId: string, body: { status?: string; admin_notes?: string }): Promise<FeedbackItem> => {
    const { data } = await api.put(`/api/v1/feedback/${feedbackId}`, body);
    return data;
  },

  delete: async (feedbackId: string): Promise<void> => {
    await api.delete(`/api/v1/feedback/${feedbackId}`);
  },
};

export default api;

// =============================================================================
// Urban Intelligence DNA
// =============================================================================

export const urbanDnaApi = {
  /** Queue DNA generation for a zone (site boundaries give the fullest picture). */
  generate: async (zoneId: string): Promise<UrbanDnaGenerateResponse> => {
    const { data } = await api.post(`/api/v1/urban-dna/zones/${zoneId}/generate`);
    return data;
  },

  /** Latest DNA snapshot for a zone, any status (404 if never generated). */
  getLatest: async (zoneId: string): Promise<UrbanDnaSnapshotResponse> => {
    const { data } = await api.get(`/api/v1/urban-dna/zones/${zoneId}`);
    return data;
  },

  /** Which datasets/DNA fields the detected city can produce for this zone. */
  capabilities: async (zoneId: string): Promise<{
    city_id: string;
    display_name: string;
    datasets: Array<Record<string, unknown>>;
    dna_fields: string[];
  }> => {
    const { data } = await api.get(`/api/v1/urban-dna/capabilities/${zoneId}`);
    return data;
  },

  /** Queue planning-agent scenario runs against the latest snapshot.
   * With a custom brief, scenario_ids is sent as [] EXPLICITLY — the server
   * would otherwise default a brief-only request to all three presets. */
  createScenarios: async (
    zoneId: string,
    scenarioIds?: string[],
    customBrief?: string,
  ): Promise<UrbanDnaScenarioListResponse> => {
    const body: Record<string, unknown> = {};
    if (customBrief?.trim()) {
      body.scenario_ids = scenarioIds ?? [];
      body.custom_brief = customBrief.trim();
    } else if (scenarioIds) {
      body.scenario_ids = scenarioIds;
    }
    const { data } = await api.post(`/api/v1/urban-dna/zones/${zoneId}/scenarios`, body);
    return data;
  },

  /** Scenario runs for the zone's latest snapshot. */
  listScenarios: async (zoneId: string): Promise<UrbanDnaScenarioListResponse> => {
    const { data } = await api.get(`/api/v1/urban-dna/zones/${zoneId}/scenarios`);
    return data;
  },

  /** Delete a CUSTOM scenario run and its drawn plan zones (presets are permanent). */
  deleteScenario: async (scenarioRowId: string): Promise<void> => {
    await api.delete(`/api/v1/urban-dna/scenarios/${scenarioRowId}`);
  },

  /** Apply a completed scenario's parameters onto the boundary zone as planning directives. */
  applyScenario: async (scenarioRowId: string): Promise<UrbanDnaApplyScenarioResponse> => {
    const { data } = await api.post(`/api/v1/urban-dna/scenarios/${scenarioRowId}/apply`);
    return data;
  },

  /** Draw the scenario's plan (streets/blocks/park/building masses) as a zone layer. */
  generatePlan: async (
    scenarioRowId: string,
    locks: string[] = [],
  ): Promise<{ scenario_row_id: string; status: string; locks: string[] }> => {
    const { data } = await api.post(
      `/api/v1/urban-dna/scenarios/${scenarioRowId}/generate-plan`,
      { locks },
    );
    return data;
  },
};
