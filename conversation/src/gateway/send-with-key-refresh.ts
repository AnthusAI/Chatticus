/**
 * Send one upstream request and, when the provider rejects the key (401 or 403), re-read the stored key once and send the
 * same request again only if the re-read value differs from the one that was rejected.
 *
 * @param send Sends the request using the key held at the moment of the call.
 * @param refreshApiKey Re-reads the stored key and reports whether its value changed; absent when no store backs the key.
 * @returns The first response, or the second when a changed key was found.
 */
export async function sendWithKeyRefresh(send: () => Promise<Response>, refreshApiKey: (() => Promise<boolean>) | undefined): Promise<Response> {
	const first = await send();
	const keyRejected = first.status === 401 || first.status === 403;
	if (!keyRejected || refreshApiKey === undefined) return first;
	if (!(await refreshApiKey())) return first;
	return send();
}
