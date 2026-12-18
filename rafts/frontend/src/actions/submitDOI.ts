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

'use server'

import { auth } from '@/auth/cadc-auth/credentials'
import convertToDataCite from '@/utilities/jsonToDataCite'
import { SUBMIT_DOI_URL, SUCCESS, MESSAGE } from '@/actions/constants'
import { createDoiFormData } from '@/actions/utils/doiFormData'
import { extractDOI } from '@/utilities/doiIdentifier'
import { uploadFile } from '@/services/canfarStorage'
import { getDOIStatus } from '@/actions/updateDOIStatus'
import { TRaftContext } from '@/context/types'
import { IResponseData } from '@/actions/types'

export const submitDOI = async (formData: TRaftContext): Promise<IResponseData<string>> => {
  const convertedJSON = convertToDataCite(formData)
  try {
    // Get the session with the access token
    const session = await auth()
    const accessToken = session?.accessToken

    if (!accessToken) {
      console.error('[submitDOI] No access token available')
      return { [SUCCESS]: false, [MESSAGE]: 'Not authenticated' }
    }

    // DOI backend expects multipart form data with JSON blobs
    const multipartFormData = createDoiFormData({ metaData: convertedJSON })

    // Note: status defaults to DRAFT on creation (set by backend).
    // PostAction handles both creation (POST without suffix) and update (POST with suffix).

    // POST without suffix = create new DOI. Backend returns 303 redirect on success.
    const response = await fetch(SUBMIT_DOI_URL, {
      method: 'POST',
      headers: {
        // Don't set Content-Type for FormData - browser will set it with boundary
        Cookie: `CADC_SSO=${accessToken}`,
      },
      body: multipartFormData,
      redirect: 'manual', // Don't follow redirects - 303 means success
    })

    // 303 redirect means success - the Location header contains the new DOI URL
    let identifier: string | undefined

    if (response.status === 303) {
      const location = response.headers.get('Location')
      identifier = location?.split('/').pop()
    } else if (!response.ok) {
      const errorText = await response.text().catch(() => '')
      console.error('[submitDOI] Error response:', response.status, errorText)
      return {
        [SUCCESS]: false,
        [MESSAGE]: `Request failed with status ${response.status}: ${errorText}`,
      }
    } else {
      const data = await response.text()
      identifier = data ? extractDOI(data)?.split('/')?.[1] : undefined
    }

    if (!identifier) {
      console.error('[submitDOI] Could not extract DOI identifier from response')
      return {
        [SUCCESS]: false,
        [MESSAGE]: 'DOI created but could not determine identifier',
      }
    }

    // DOI created successfully - now upload RAFT.json with metadata (both must succeed)
    const raftDataWithMeta: TRaftContext = {
      ...formData,
      createdBy: session?.user?.name || '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      updatedBy: session?.user?.name || '',
      version: 1,
      statusHistory: [],
    }
    const doiStatus = await getDOIStatus(identifier, accessToken)
    const dataDirectory = doiStatus?.dataDirectory?.trim()
    if (!dataDirectory) {
      console.error(`[submitDOI] ${identifier}: status returned no data directory`)
      return {
        [SUCCESS]: false,
        [MESSAGE]: `DOI created (${identifier}) but its data folder was not available`,
      }
    }

    console.log(`[submitDOI] ${identifier}: uploading RAFTS.json to ${dataDirectory}`)
    const uploadResult = await uploadFile(identifier, raftDataWithMeta, accessToken, dataDirectory)
    if (uploadResult.error) {
      console.error('[submitDOI] RAFT.json upload failed:', uploadResult.error.message)
      return {
        [SUCCESS]: false,
        [MESSAGE]: `DOI created (${identifier}) but RAFTS data save failed: ${uploadResult.error.message}`,
      }
    }

    return { [SUCCESS]: true, data: identifier }
  } catch (error) {
    console.error('[submitDOI] Exception:', error)
    return {
      [SUCCESS]: false,
      [MESSAGE]: error instanceof Error ? error.message : 'An unknown error occurred',
    }
  }
}
