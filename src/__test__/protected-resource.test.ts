import {describe, expect, it} from '@jest/globals';
import type {IncomingMessage} from 'node:http';
import {createProtectedResource, protectedResourceMetadataUrl} from '../index';
import {fakeTenant} from './helpers';

const RESOURCE = 'https://mcp.acme.test/mcp';

describe('createProtectedResource (re-exported from @9in-io/sdk)', () => {
    const tenant = fakeTenant();
    const mcp = createProtectedResource({resource: RESOURCE, issuer: tenant.issuer, scopes: ['files:read'], fetch: tenant.fetch});
    const request = (authorization?: string) => ({headers: authorization ? {authorization} : {}}) as unknown as IncomingMessage;

    it('serves the RFC 9728 metadata location', () => {
        expect(protectedResourceMetadataUrl(RESOURCE)).toBe('https://mcp.acme.test/.well-known/oauth-protected-resource/mcp');
        expect(mcp.metadataPath).toBe('/.well-known/oauth-protected-resource/mcp');
        expect(mcp.metadata()).toMatchObject({resource: RESOURCE, authorization_servers: [tenant.issuer], scopes_supported: ['files:read']});
    });

    it('takes a node:http request: accepts a token for this server, challenges the rest', async () => {
        const ok = await mcp.authenticate(request(`Bearer ${tenant.sign({aud: RESOURCE, scope: 'openid files:read'})}`), {scope: 'files:read'});
        expect(ok.ok && ok.claims.sub).toBe('usr_1');

        const none = await mcp.authenticate(request());
        expect(!none.ok && [none.status, none.wwwAuthenticate]).toEqual([401, `Bearer resource_metadata="https://mcp.acme.test/.well-known/oauth-protected-resource/mcp", scope="files:read"`]);

        const elsewhere = await mcp.authenticate(request(`Bearer ${tenant.sign({aud: 'https://api.acme.test'})}`));
        expect(!elsewhere.ok && [elsewhere.status, elsewhere.error]).toEqual([401, 'invalid_token']);

        const scope = await mcp.authenticate(request(`Bearer ${tenant.sign({aud: RESOURCE, scope: 'openid'})}`), {scope: 'files:read'});
        expect(!scope.ok && [scope.status, scope.error]).toEqual([403, 'insufficient_scope']);
    });
});
