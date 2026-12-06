import axios from 'axios';
import { getApiBaseUrl } from '../../apiConfig';

const resolvedBase = getApiBaseUrl();

const instance = axios.create({
  baseURL: resolvedBase ? `${resolvedBase}/api/v1` : '/api/v1',
});

// Don't manually set Content-Type for FormData uploads
// The browser will automatically set it with the correct boundary parameter
// instance.defaults.headers.common['Content-Type'] = 'multipart/form-data';

export default instance;

