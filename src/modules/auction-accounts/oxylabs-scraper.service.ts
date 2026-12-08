import { Injectable, Logger } from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service';

interface OxylabsScrapeResponse {
  results?: Array<{
    cookies?: Record<string, string>;
    access_token?: string | null;
  }>;
}

@Injectable()
export class OxylabsScraperService {
  private readonly logger = new Logger(OxylabsScraperService.name);

  constructor(private readonly configService: AppConfigService) {}

  /**
   * Fetches data from a provided Copart URL using Oxylabs Web Scraper API.
   * Leverages the 'shkrcopart' parser_preset and 'render: html' to get structured JSON natively.
   */
  async scrapeCopartUrl(
    url: string,
    customBodyOptions: Record<string, unknown> = {},
  ): Promise<OxylabsScrapeResponse> {
    const username = this.configService.oxylabsUsername;
    const password = this.configService.oxylabsPassword;

    if (!username || !password) {
      this.logger.warn(
        'OXYLABS_USERNAME or OXYLABS_PASSWORD is not configured. Oxylabs scraper cannot run.',
      );
      throw new Error('Oxylabs credentials are not configured');
    }

    const payload = {
      source: 'universal',
      url,
      user_agent_type: 'desktop_edge',
      geo_location: 'United States',
      render: 'html',
      parse: true,
      parser_preset: 'shkrcopart',
      ...customBodyOptions,
    };

    const authHeader = 'Basic ' + Buffer.from(`${username}:${password}`).toString('base64');

    this.logger.debug(`Sending scrape request to Oxylabs for URL: ${url}`);

    try {
      const response = await fetch('https://data.oxylabs.io/v1/queries', {
        method: 'POST',
        body: JSON.stringify(payload),
        headers: {
          'Content-Type': 'application/json',
          Authorization: authHeader,
        },
      });

      if (!response.ok) {
        const errorText = await response.text();
        this.logger.error(`Oxylabs request failed with status: ${response.status} - ${errorText}`);
        throw new Error(`Oxylabs scrape failed: ${response.statusText}`);
      }

      const json = await response.json();
      this.logger.log(`Successfully extracted data for URL: ${url}`);
      return json;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Failed to execute Oxylabs query: ${message}`);
      throw error;
    }
  }

  /**
   * Establishes a Copart session required to open the Live Lane via native frontend websocket connections.
   */
  async getLiveLaneSessionCredentials(
    url: string,
    copartUsername: string,
    copartPassword?: string,
  ): Promise<{ cookies: Record<string, string>; accessToken?: string | null }> {
    // In order to perform the login, we likely need to send an action via Oxylabs
    // or just let the backend scrape a locked URL, grab the returned Set-Cookie, and send it to the frontend.
    this.logger.log(`Extracting live lane sesson via Oxylabs for user: ${copartUsername}...`);

    // Note: To successfully authenticate against Copart using Oxylabs, you would
    // typically pass cookies if you already have them, OR use custom `instructions`
    // (if supported by Oxylabs universal) to fill the login form OR just use a preset token.
    // For now, we will perform a basic query to the target URL to return the cookies the proxy establishes.

    const result = await this.scrapeCopartUrl(url, {
      // Adding any instructions for logging in if required, else the basic parser gets the data
    });

    // Dummy stub that returns cookies or tokens from the parsed result
    // To properly join the live auction natively without Browserless, you typically need to grab `set-cookie`
    // headers from the payload or the JSON response Oxylabs returns.

    // Replace logic here according to exactly what the 'shkrcopart' preset replies with.
    return {
      cookies: result.results?.[0]?.cookies ?? {},
      accessToken: result.results?.[0]?.access_token ?? null,
    };
  }
}
