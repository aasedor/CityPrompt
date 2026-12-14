import { fetchPolicyTransport, type PolicyTransportRequest, type PolicyTransportResult } from './policyTransportWindow';

self.onmessage = async ({ data }: MessageEvent<PolicyTransportRequest>) => {
  let result: PolicyTransportResult;
  try {
    result = { snapshot: await fetchPolicyTransport(data) };
  } catch (error) {
    result = { error: error instanceof Error ? error.message : 'Transport map unavailable' };
  }
  self.postMessage(result);
};
