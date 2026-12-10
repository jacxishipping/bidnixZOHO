import { getAutoLoginScript } from './autoLoginScript';

function extractAssignment(script: string, name: string): unknown {
  const match = script.match(new RegExp(`var ${name} = (.*);`));
  if (!match) {
    throw new Error(`Assignment for ${name} not found`);
  }

  return JSON.parse(match[1]);
}

describe('getAutoLoginScript', () => {
  it('embeds the credentials as JSON literals', () => {
    const script = getAutoLoginScript('broker@example.com', 'hunter2');

    expect(script).toContain('username: "broker@example.com"');
    expect(script).toContain('password: "hunter2"');
  });

  it('escapes quotes and backslashes in the credentials', () => {
    const script = getAutoLoginScript('weird"user\\name', 'pa"ss\\word\nnext');

    expect(script).toContain(`username: ${JSON.stringify('weird"user\\name')}`);
    expect(script).toContain(`password: ${JSON.stringify('pa"ss\\word\nnext')}`);
    expect(script).not.toContain('\nnext');
  });

  it('defaults the region and next URL to empty strings', () => {
    const script = getAutoLoginScript('user', 'pass');

    expect(extractAssignment(script, 'requestedRegion')).toBe('');
    expect(extractAssignment(script, 'requestedNextUrl')).toBe('');
  });

  it('embeds the requested region and target URL', () => {
    const script = getAutoLoginScript('user', 'pass', 'https://www.copart.ca/dashboard', 'ca');

    expect(extractAssignment(script, 'requestedRegion')).toBe('ca');
    expect(extractAssignment(script, 'requestedNextUrl')).toBe('https://www.copart.ca/dashboard');
  });

  it('keeps the region resolution and processLogin flow in the script', () => {
    const script = getAutoLoginScript('user', 'pass');

    expect(script).toContain('function resolveRegion()');
    expect(script).toContain('https://www.copart.com/processLogin');
    expect(script).toContain('https://www.copart.ca/processLogin');
    expect(script).toContain('https://www.copart.co.uk/processLogin');
    expect(script).toContain('https://www.copartmea.com/processLogin');
    expect(script.trim().endsWith('true;')).toBe(true);
  });
});
