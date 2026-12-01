/**
 * Restaura sessão do portal no boot sem apagar token em erros temporários de rede ou 5xx.
 */
export async function restorePortalSession({
  fetchMe,
  clearToken,
  clearTenantOverride
} = {}) {
  try {
    const data = await fetchMe();
    return {
      ok: true,
      data,
      clearedSession: false,
      connectionError: false
    };
  } catch (err) {
    const status = Number(err?.status || 0);
    if (status === 401 || status === 403) {
      if (typeof clearToken === 'function') clearToken();
      if (typeof clearTenantOverride === 'function') clearTenantOverride();
      return {
        ok: false,
        error: err,
        clearedSession: true,
        connectionError: false
      };
    }
    return {
      ok: false,
      error: err,
      clearedSession: false,
      connectionError: true
    };
  }
}
