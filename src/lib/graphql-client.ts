export async function fetchGraphQL(query: string, variables: any = {}, userId?: string) {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    if (userId) {
      headers['X-Hasura-User-Id'] = userId;
    }

    const res = await fetch('/api/graphql', {
      method: 'POST',
      headers,
      body: JSON.stringify({ query, variables }),
    });

    const body = await res.json();
    if (body.errors) {
      return { __error: body.errors[0].message || 'GraphQL execution failed' };
    }
    return body.data;
  } catch (err: any) {
    console.error('GraphQL fetch error:', err);
    return { __error: err.message || 'Network error occurred' };
  }
}
