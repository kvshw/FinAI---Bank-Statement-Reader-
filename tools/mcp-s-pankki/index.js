#!/usr/bin/env node

/**
 * MCP server for S-Pankki parser
 * Exposes parser tools for use in Cursor
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ErrorCode,
  McpError,
} from '@modelcontextprotocol/sdk/types.js';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

const PARSER_API_URL = process.env.PARSER_API_URL || 'http://localhost:8000';

class SPankkiParserServer {
  constructor() {
    this.server = new Server(
      {
        name: 's-pankki-parser',
        version: '0.1.0',
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    this.setupHandlers();
  }

  setupHandlers() {
    this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: [
        {
          name: 'parseStatement',
          description: 'Parse an S-Pankki PDF statement and extract transactions',
          inputSchema: {
            type: 'object',
            properties: {
              pdfPath: {
                type: 'string',
                description: 'Path to the PDF file to parse',
              },
            },
            required: ['pdfPath'],
          },
        },
        {
          name: 'renderPage',
          description: 'Render a PDF page to PNG image',
          inputSchema: {
            type: 'object',
            properties: {
              pdfPath: {
                type: 'string',
                description: 'Path to the PDF file',
              },
              page: {
                type: 'number',
                description: 'Page number (0-indexed)',
              },
            },
            required: ['pdfPath', 'page'],
          },
        },
        {
          name: 'toCSV',
          description: 'Export transactions from a statement to CSV',
          inputSchema: {
            type: 'object',
            properties: {
              statementId: {
                type: 'string',
                description: 'Statement ID from Supabase',
              },
            },
            required: ['statementId'],
          },
        },
      ],
    }));

    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;

      try {
        switch (name) {
          case 'parseStatement':
            return await this.parseStatement(args.pdfPath);
          case 'renderPage':
            return await this.renderPage(args.pdfPath, args.page);
          case 'toCSV':
            return await this.toCSV(args.statementId);
          default:
            throw new McpError(
              ErrorCode.MethodNotFound,
              `Unknown tool: ${name}`
            );
        }
      } catch (error) {
        throw new McpError(
          ErrorCode.InternalError,
          `Tool execution failed: ${error.message}`
        );
      }
    });
  }

  async parseStatement(pdfPath) {
    try {
      // Use CLI or API endpoint
      // Try CLI first (direct Python call)
      try {
        const { stdout } = await execAsync(
          `python -m app.cli parse "${pdfPath}"`,
          { cwd: join(process.cwd(), 'apps/api') }
        );
        return {
          content: [
            {
              type: 'text',
              text: stdout,
            },
          ],
        };
      } catch (cliError) {
        // Fallback to API - use curl for simplicity
        const { stdout } = await execAsync(
          `curl -X POST -F "file=@${pdfPath}" ${PARSER_API_URL}/parse/statement`
        );
        return {
          content: [
            {
              type: 'text',
              text: stdout,
            },
          ],
        };
      }
    } catch (error) {
      throw new Error(`Failed to parse statement: ${error.message}`);
    }
  }

  async renderPage(pdfPath, page) {
    try {
      const { stdout } = await execAsync(
        `curl -s "${PARSER_API_URL}/page-image?pdf=${encodeURIComponent(pdfPath)}&page=${page}" -o /tmp/statement_page_${page}.png`
      );
      return {
        content: [
          {
            type: 'text',
            text: `Page rendered to: /tmp/statement_page_${page}.png`,
          },
        ],
      };
    } catch (error) {
      throw new Error(`Failed to render page: ${error.message}`);
    }
  }

  async toCSV(statementId) {
    // This would query Supabase and export to CSV
    // For now, return a placeholder
    return {
      content: [
        {
          type: 'text',
          text: `CSV export for statement ${statementId} would be generated here. This requires Supabase connection.`,
        },
      ],
    };
  }

  async run() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error('S-Pankki Parser MCP server running on stdio');
  }
}

const server = new SPankkiParserServer();
server.run().catch(console.error);

