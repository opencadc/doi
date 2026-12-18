/*
 ************************************************************************
 *******************  CANADIAN ASTRONOMY DATA CENTRE  *******************
 **************  CENTRE CANADIEN DE DONNÉES ASTRONOMIQUES  **************
 *
 *  (c) 2026.                            (c) 2026.
 *  Government of Canada                 Gouvernement du Canada
 *  National Research Council            Conseil national de recherches
 *  Ottawa, Canada, K1A 0R6              Ottawa, Canada, K1A 0R6
 *  All rights reserved                  Tous droits réservés
 *
 *  NRC disclaims any warranties,        Le CNRC dénie toute garantie
 *  expressed, implied, or               énoncée, implicite ou légale,
 *  statutory, of any kind with          de quelque nature que ce
 *  respect to the software,             soit, concernant le logiciel,
 *  including without limitation         y compris sans restriction
 *  any warranty of merchantability      toute garantie de valeur
 *  or fitness for a particular          marchande ou de pertinence
 *  purpose. NRC shall not be            pour un usage particulier.
 *  liable in any event for any          Le CNRC ne pourra en aucun cas
 *  damages, whether direct or           être tenu responsable de tout
 *  indirect, special or general,        dommage, direct ou indirect,
 *  consequential or incidental,         particulier ou général,
 *  arising from the use of the          accessoire ou fortuit, résultant
 *  software.  Neither the name          de l'utilisation du logiciel. Ni
 *  of the National Research             le nom du Conseil National de
 *  Council of Canada nor the            Recherches du Canada ni les noms
 *  names of its contributors may        de ses  participants ne peuvent
 *  be used to endorse or promote        être utilisés pour approuver ou
 *  products derived from this           promouvoir les produits dérivés
 *  software without specific prior      de ce logiciel sans autorisation
 *  written permission.                  préalable et particulière
 *                                       par écrit.
 *
 *  This file is part of the             Ce fichier fait partie du projet
 *  OpenCADC project.                    OpenCADC.
 *
 *  OpenCADC is free software:           OpenCADC est un logiciel libre ;
 *  you can redistribute it and/or       vous pouvez le redistribuer ou le
 *  modify it under the terms of         modifier suivant les termes de
 *  the GNU Affero General Public        la "GNU Affero General Public
 *  License as published by the          License" telle que publiée
 *  Free Software Foundation,            par la Free Software Foundation
 *  either version 3 of the              : soit la version 3 de cette
 *  License, or (at your option)         licence, soit (à votre gré)
 *  any later version.                   toute version ultérieure.
 *
 *  OpenCADC is distributed in the       OpenCADC est distribué
 *  hope that it will be useful,         dans l'espoir qu'il vous
 *  but WITHOUT ANY WARRANTY;            sera utile, mais SANS AUCUNE
 *  without even the implied             GARANTIE : sans même la garantie
 *  warranty of MERCHANTABILITY          implicite de COMMERCIALISABILITÉ
 *  or FITNESS FOR A PARTICULAR          ni d'ADÉQUATION À UN OBJECTIF
 *  PURPOSE.  See the GNU Affero         PARTICULIER. Consultez la Licence
 *  General Public License for           Générale Publique GNU Affero
 *  more details.                        pour plus de détails.
 *
 *  You should have received             Vous devriez avoir reçu une
 *  a copy of the GNU Affero             copie de la Licence Générale
 *  General Public License along         Publique GNU Affero avec
 *  with OpenCADC.  If not, see          OpenCADC ; si ce n'est
 *  <http://www.gnu.org/licenses/>.      pas le cas, consultez :
 *                                       <http://www.gnu.org/licenses/>.
 *
 ************************************************************************
 */

/**
 * CADC access-service SSO hop.
 *
 * POST {access}/sso with the login token. The service answers with a URL the
 * browser must open. Each GET sets CADC_SSO for that host and 303s to the next
 * site in `sites` (www.canfar.net, www.cadc-ccda.hia-iha.nrc-cnrc.gc.ca, and
 * any other host in the access service's SSO_SERVERS). The last hop lands on
 * the RAFTS page named by `referer`.
 */

import { parseCADCSSOCookie } from '@/auth/cadc-auth/parseCADCSSOCookie'

export const CANFAR_ACCESS_BASE =
  process.env.NEXT_CANFAR_ACCESS_URL || 'https://www.canfar.net/access'

const LOCALE_PREFIX = /^\/(en|fr)(\/|$)/

/** Relative in-app path. Rejects protocol-relative and absolute URLs. */
export function safeReturnPath(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('://')) {
    return '/'
  }
  return value
}

/**
 * Where to send the user after the cookie session is created.
 * Login pages carry the real destination in `returnUrl`.
 */
export function ssoReturnPath(pathname: string, returnUrlParam: string | null): string {
  const bare = pathname.replace(LOCALE_PREFIX, '/')
  if (bare === '/login' || bare === '/login-required') {
    return safeReturnPath(returnUrlParam)
  }
  return safeReturnPath(pathname)
}

/** Absolute RAFTS URL the access hop should land on. */
export function appLandingUrl(returnPath: string | null | undefined): string | null {
  const configured = process.env.NEXTAUTH_URL
  if (!configured) return null
  let base: URL
  try {
    base = new URL(configured)
  } catch {
    return null
  }
  const basePath = (process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/$/, '')
  const prefix = base.pathname === '/' ? basePath : base.pathname.replace(/\/$/, '')
  return `${base.origin}${prefix}${safeReturnPath(returnPath)}`
}

/**
 * Resolve the body of POST /access/sso against the access origin.
 * The body is a path such as `/access/sso?cookieValue=…&referer=…&sites=…`.
 */
export function resolveAccessSsoUrl(accessBaseUrl: string, responseBody: string): string | null {
  const relative = responseBody.trim()
  if (!relative) return null
  try {
    const base = new URL(`${accessBaseUrl.replace(/\/+$/, '')}/`)
    const resolved = new URL(relative, base)
    if (resolved.origin !== base.origin) return null
    if (!resolved.pathname.startsWith('/access/sso')) return null
    return resolved.toString()
  } catch {
    return null
  }
}

/**
 * Ask the access service for the first hop. The browser has to navigate to
 * the result; fetching it here would keep the Set-Cookie headers on the server.
 */
export async function requestAccessSsoUrl(
  token: string,
  targetURL: string,
): Promise<string | null> {
  const accessBase = CANFAR_ACCESS_BASE.replace(/\/+$/, '')
  const response = await fetch(`${accessBase}/sso`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'text/plain',
    },
    body: new URLSearchParams({ cookieValue: token, targetURL }).toString(),
    redirect: 'manual',
  })
  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get('location')
    if (location) return resolveAccessSsoUrl(accessBase, location)
  }
  if (!response.ok) {
    console.warn('[SSO] access hand-off failed:', response.status)
    return null
  }
  const url = resolveAccessSsoUrl(accessBase, await response.text())
  if (!url) console.warn('[SSO] access hand-off returned an unusable URL')
  return url
}

/** Hosts where access logout clears CADC_SSO. Localhost never stores that cookie. */
export function onSharedSsoHost(hostname: string): boolean {
  return (
    hostname === 'canfar.net' ||
    hostname.endsWith('.canfar.net') ||
    hostname === 'cadc-ccda.hia-iha.nrc-cnrc.gc.ca' ||
    hostname.endsWith('.cadc-ccda.hia-iha.nrc-cnrc.gc.ca')
  )
}

/**
 * Another CANFAR app logged the browser out when this host should still have
 * CADC_SSO and the cookie is missing or expired. Access logout only expires
 * the cookie; the bearer token stored in the RAFTS session stays valid, so
 * whoami would still succeed.
 */
export function sharedSsoCookieMissing(hostname: string, ssoCookie: string | undefined): boolean {
  if (!onSharedSsoHost(hostname)) return false
  if (!ssoCookie) return true
  return parseCADCSSOCookie(ssoCookie) === null
}

/** Logout URL. On a CANFAR or CADC host, start the hop there. Otherwise use canfar.net. */
export function accessLogoutUrl(pageUrl: string): string {
  const page = new URL(pageUrl)
  const accessOrigin = onSharedSsoHost(page.hostname) ? page.origin : 'https://www.canfar.net'
  return `${accessOrigin}/access/logout?target=${encodeURIComponent(page.href)}`
}
