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

import { afterEach, describe, expect, it } from 'vitest'
import {
  accessLogoutUrl,
  appLandingUrl,
  onSharedSsoHost,
  sharedSsoCookieMissing,
  resolveAccessSsoUrl,
  safeReturnPath,
  ssoReturnPath,
} from '@/auth/cadc-auth/accessSso'

describe('safeReturnPath', () => {
  it('keeps an in-app path', () => {
    expect(safeReturnPath('/en/view/rafts/26.0038')).toBe('/en/view/rafts/26.0038')
  })

  it('rejects absolute and protocol-relative urls', () => {
    expect(safeReturnPath('https://evil.example/rafts')).toBe('/')
    expect(safeReturnPath('//evil.example/rafts')).toBe('/')
    expect(safeReturnPath(null)).toBe('/')
  })
})

describe('ssoReturnPath', () => {
  it('uses returnUrl from the login page', () => {
    expect(ssoReturnPath('/en/login', '/en/view/rafts/26.0038')).toBe('/en/view/rafts/26.0038')
    expect(ssoReturnPath('/login-required', '/review/rafts')).toBe('/review/rafts')
  })

  it('keeps the current page when the user is not on login', () => {
    expect(ssoReturnPath('/en/review/rafts/26.0038', null)).toBe('/en/review/rafts/26.0038')
  })
})

describe('appLandingUrl', () => {
  afterEach(() => {
    delete process.env.NEXTAUTH_URL
    delete process.env.NEXT_PUBLIC_BASE_PATH
  })

  it('adds the rafts base path when NEXTAUTH_URL is the origin', () => {
    process.env.NEXTAUTH_URL = 'http://localhost:3000'
    process.env.NEXT_PUBLIC_BASE_PATH = '/rafts'
    expect(appLandingUrl('/en/view/rafts/26.0038')).toBe(
      'http://localhost:3000/rafts/en/view/rafts/26.0038',
    )
  })

  it('does not double a base path already present on NEXTAUTH_URL', () => {
    process.env.NEXTAUTH_URL = 'https://www.canfar.net/rafts'
    process.env.NEXT_PUBLIC_BASE_PATH = '/rafts'
    expect(appLandingUrl('/en/')).toBe('https://www.canfar.net/rafts/en/')
  })
})

describe('resolveAccessSsoUrl', () => {
  const access = 'https://www.canfar.net/access'
  const hop =
    '/access/sso?cookieValue=t&referer=https%3A%2F%2Fwww.canfar.net%2Frafts%2F&sites=www.canfar.net,www.cadc-ccda.hia-iha.nrc-cnrc.gc.ca'

  it('resolves the access hop and keeps both sites', () => {
    const url = resolveAccessSsoUrl(access, hop)
    expect(url).toBe(`https://www.canfar.net${hop}`)
    expect(new URL(url!).searchParams.get('sites')).toBe(
      'www.canfar.net,www.cadc-ccda.hia-iha.nrc-cnrc.gc.ca',
    )
  })

  it('rejects a url that leaves the access origin', () => {
    expect(resolveAccessSsoUrl(access, 'https://evil.example/access/sso')).toBeNull()
    expect(resolveAccessSsoUrl(access, '')).toBeNull()
  })
})

function ssoCookie(expiry: number): string {
  const params = new URLSearchParams()
  params.set('expirytime', String(expiry))
  params.set('userID', 'szautkin')
  params.set('signature', 'abc')
  return Buffer.from(params.toString()).toString('base64')
}

describe('sharedSsoCookieMissing', () => {
  it('ignores localhost, where CADC_SSO is never stored', () => {
    expect(onSharedSsoHost('localhost')).toBe(false)
    expect(sharedSsoCookieMissing('localhost', undefined)).toBe(false)
  })

  it('is missing on canfar and cadc-ccda when the cookie is gone or expired', () => {
    expect(onSharedSsoHost('www.canfar.net')).toBe(true)
    expect(onSharedSsoHost('www.cadc-ccda.hia-iha.nrc-cnrc.gc.ca')).toBe(true)
    expect(sharedSsoCookieMissing('www.canfar.net', undefined)).toBe(true)
    expect(sharedSsoCookieMissing('www.canfar.net', 'not-a-cookie')).toBe(true)
    expect(sharedSsoCookieMissing('www.canfar.net', ssoCookie(Date.now() - 1000))).toBe(true)
  })

  it('stays signed in while the shared cookie is still valid', () => {
    expect(sharedSsoCookieMissing('www.canfar.net', ssoCookie(Date.now() + 60_000))).toBe(false)
  })
})

describe('accessLogoutUrl', () => {
  it('starts the hop on canfar when the page is already there', () => {
    expect(accessLogoutUrl('https://www.canfar.net/rafts/')).toBe(
      'https://www.canfar.net/access/logout?target=' +
        encodeURIComponent('https://www.canfar.net/rafts/'),
    )
  })

  it('starts the hop on cadc-ccda when the page is served from that host', () => {
    const page = 'https://www.cadc-ccda.hia-iha.nrc-cnrc.gc.ca/rafts/'
    expect(accessLogoutUrl(page)).toBe(
      'https://www.cadc-ccda.hia-iha.nrc-cnrc.gc.ca/access/logout?target=' +
        encodeURIComponent(page),
    )
  })

  it('uses canfar.net from localhost so the cookie can still be cleared', () => {
    expect(accessLogoutUrl('http://localhost:3000/rafts/')).toBe(
      'https://www.canfar.net/access/logout?target=' +
        encodeURIComponent('http://localhost:3000/rafts/'),
    )
  })
})
