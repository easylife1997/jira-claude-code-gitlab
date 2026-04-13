#!/usr/bin/env node

const http = require('http');
const readline = require('readline');

const SERVER_URL = process.env.MCP_SERVER_URL || 'http://localhost:8080';
const USER_ID = process.env.MCP_USER_ID || 'default';
const API_KEY = process.env.MCP_API_KEY || '';

// 构建带 userId 参数的 URL
function mcpUrl(path, extraParams = '') {
  const sep = path.includes('?') ? '&' : '?';
  return `${SERVER_URL}${path}${sep}userId=${USER_ID}${extraParams ? '&' + extraParams : ''}`;
}

// 默认请求头（带 API Key）
function defaultHeaders() {
  const headers = {};
  if (API_KEY) headers['X-API-Key'] = API_KEY;
  return headers;
}

function httpRequest(url, options = {}) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const mergedHeaders = { ...defaultHeaders(), ...(options.headers || {}) };
    const req = http.request({
      hostname: urlObj.hostname,
      port: urlObj.port,
      path: urlObj.pathname + urlObj.search,
      method: options.method || 'GET',
      headers: mergedHeaders
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch (e) { resolve(data); }
      });
    });
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

function sendResponse(response) {
  process.stdout.write(JSON.stringify(response) + '\n');
}

const TOOLS = [
  // ===== 实例管理工具 =====
  {
    name: 'admin_register_instance',
    description: '【管理员】注册一个新的 Jira 或 GitLab 实例。注册 Jira 实例时会自动拉取字段映射。',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', description: '实例类型：JIRA 或 GITLAB' },
        name: { type: 'string', description: '实例显示名称，如"研发中心Jira"' },
        base_url: { type: 'string', description: '实例 URL，如 http://jira.example.com:8080' },
        admin_token: { type: 'string', description: '管理员 Token（用于自动拉取字段配置）' }
      },
      required: ['type', 'name', 'base_url', 'admin_token']
    }
  },
  {
    name: 'jira_switch_instance',
    description: '切换当前用户使用的 Jira 实例。会列出所有可用的 Jira 实例供选择。',
    inputSchema: {
      type: 'object',
      properties: {
        instance_id: { type: 'string', description: 'Jira 实例 ID（不提供则列出所有可用实例）' },
        user_id: { type: 'string', description: '用户 ID，默认 default' }
      },
      required: []
    }
  },
  {
    name: 'gitlab_switch_instance',
    description: '切换当前用户使用的 GitLab 实例。会列出所有可用的 GitLab 实例供选择。',
    inputSchema: {
      type: 'object',
      properties: {
        instance_id: { type: 'string', description: 'GitLab 实例 ID（不提供则列出所有可用实例）' },
        user_id: { type: 'string', description: '用户 ID，默认 default' }
      },
      required: []
    }
  },
  // ===== Jira 工具 =====
  {
    name: 'jira_list_projects',
    description: '【第1步-必须】获取 Jira 项目列表。创建 Issue 前必须先调用此工具，将项目列表展示给用户，让用户选择目标项目。',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'jira_get_project_metadata',
    description: '【第2步-必须】用户选择项目后，立即调用此工具一次性获取该项目的所有元数据（问题类型、用户列表、Epic列表、Sprint列表、问题链接类型）。获取后必须：1) 将问题类型列表以编号形式完整展示给用户（如：1. 任务 2. 故事 3. 缺陷），让用户输入编号选择（不可自动推断）；2) 将用户列表以编号形式完整展示（如：1. 张三 2. 李四 ... 20. 王五），让用户输入编号选择经办人；3) 将 Sprint 列表以编号形式完整展示，让用户输入编号选择。对于选项超过 4 个的字段，必须使用编号列表而非选择组件，确保用户能看到所有选项。',
    inputSchema: {
      type: 'object',
      properties: {
        project_key: { type: 'string', description: '用户选择的项目 Key' }
      },
      required: ['project_key']
    }
  },
  {
    name: 'jira_list_issue_types',
    description: '【备用】获取指定项目可用的 Issue 类型。如果已经调用了 jira_get_project_metadata，则不需要再调用此工具。',
    inputSchema: {
      type: 'object',
      properties: {
        project_key: { type: 'string', description: '项目 Key' }
      },
      required: ['project_key']
    }
  },
  {
    name: 'jira_list_create_fields',
    description: '【第3步-必须】用户选择问题类型后，调用此工具获取创建 Issue 时的字段配置（哪些字段可用、哪些必填）。',
    inputSchema: {
      type: 'object',
      properties: {
        project_key: { type: 'string', description: '项目 Key' },
        issue_type_id: { type: 'string', description: '问题类型 ID' }
      },
      required: ['project_key', 'issue_type_id']
    }
  },
  {
    name: 'jira_list_users',
    description: '【备用】获取指定项目的可分配用户列表。如果已经调用了 jira_get_project_metadata，则不需要再调用此工具。',
    inputSchema: {
      type: 'object',
      properties: {
        project_key: { type: 'string', description: '项目 Key' }
      },
      required: ['project_key']
    }
  },
  {
    name: 'jira_list_epics',
    description: '【备用】获取指定项目的 Epic 列表。如果已经调用了 jira_get_project_metadata，则不需要再调用此工具。',
    inputSchema: {
      type: 'object',
      properties: {
        project_key: { type: 'string', description: '项目 Key' }
      },
      required: ['project_key']
    }
  },
  {
    name: 'jira_list_sprints',
    description: '【备用】获取指定项目的 Sprint 列表。如果已经调用了 jira_get_project_metadata，则不需要再调用此工具。',
    inputSchema: {
      type: 'object',
      properties: {
        project_key: { type: 'string', description: '项目 Key' }
      },
      required: ['project_key']
    }
  },
  {
    name: 'jira_list_link_types',
    description: '【备用】获取问题链接类型列表。如果已经调用了 jira_get_project_metadata，则不需要再调用此工具。',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'jira_create_issue',
    description: '【最后一步】创建 Issue。调用前必须确保以下字段都经过用户明确选择或确认（不可由AI自动推断）：1.项目（用户选择）2.问题类型（用户从编号列表中选择）3.经办人（用户从编号列表中选择，必须使用 jira_get_project_metadata 返回的 name 字段值，不要使用 displayName）4.标题和描述（用户确认）5.预估工时（AI建议，用户确认）6.可选字段如Epic、Sprint、优先级、问题链接、目标日期（逐一询问用户是否填写）。描述字段必须使用 Jira Wiki 标记语言格式：标题用 h1. h2. h3.，粗体用 *text*，列表用 * 或 #，代码块用 {code}...{code}，表格用 ||header|| 和 |cell|。',
    inputSchema: {
      type: 'object',
      properties: {
        project_key: { type: 'string', description: '项目 Key' },
        issue_type_id: { type: 'string', description: '问题类型 ID' },
        summary: { type: 'string', description: 'Issue 标题' },
        description: { type: 'string', description: 'Issue 详细描述' },
        assignee: { type: 'string', description: '经办人用户名' },
        original_estimate: { type: 'string', description: '预估工时，如 2h、1d、3d、1w' },
        priority: { type: 'string', description: '优先级：Highest/High/Medium/Low/Lowest' },
        epic_link: { type: 'string', description: 'Epic 的 Issue Key，如 SEEN-100' },
        sprint_id: { type: 'string', description: 'Sprint ID' },
        start_date: { type: 'string', description: '目标开始日期，格式 YYYY-MM-DD' },
        end_date: { type: 'string', description: '目标结束日期，格式 YYYY-MM-DD' },
        link_type: { type: 'string', description: '问题链接类型名称，如 Blocks、Relates' },
        link_issue_key: { type: 'string', description: '要链接的目标 Issue Key' }
      },
      required: ['project_key', 'issue_type_id', 'summary', 'description', 'original_estimate']
    }
  }
];

async function handleRequest(request) {
  const { method, id, params } = request;

  switch (method) {
    case 'initialize':
      sendResponse({
        jsonrpc: '2.0', id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'jira-gitlab-mcp', version: '3.0.0' }
        }
      });
      break;

    case 'notifications/initialized':
      break;

    case 'tools/list':
      sendResponse({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
      break;

    case 'tools/call':
      try {
        const { name, arguments: args } = params;
        let result;

        switch (name) {
          // ===== 实例管理 =====
          case 'admin_register_instance':
            result = await httpRequest(`${SERVER_URL}/api/admin/instance`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(args)
            });
            break;

          case 'jira_switch_instance':
            if (!args.instance_id) {
              result = await httpRequest(mcpUrl('/api/mcp/instances', 'type=JIRA'));
              result = { message: '请选择 Jira 实例（提供 instance_id 参数）', instances: result };
            } else {
              result = await httpRequest(mcpUrl('/api/mcp/jira/switch-instance'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_id: USER_ID, instance_id: args.instance_id })
              });
            }
            break;

          case 'gitlab_switch_instance':
            if (!args.instance_id) {
              result = await httpRequest(mcpUrl('/api/mcp/instances', 'type=GITLAB'));
              result = { message: '请选择 GitLab 实例（提供 instance_id 参数）', instances: result };
            } else {
              result = await httpRequest(mcpUrl('/api/mcp/gitlab/switch-instance'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_id: USER_ID, instance_id: args.instance_id })
              });
            }
            break;

          // ===== Jira 操作 =====
          case 'jira_list_projects':
            result = await httpRequest(mcpUrl('/api/mcp/jira/projects'));
            break;
          case 'jira_get_project_metadata':
            const [issueTypes, users, epics, sprints, linkTypes] = await Promise.all([
              httpRequest(mcpUrl('/api/mcp/jira/issue-types', `projectKey=${args.project_key}`)),
              httpRequest(mcpUrl('/api/mcp/jira/users', `projectKey=${args.project_key}`)),
              httpRequest(mcpUrl('/api/mcp/jira/epics', `projectKey=${args.project_key}`)),
              httpRequest(mcpUrl('/api/mcp/jira/sprints', `projectKey=${args.project_key}`)),
              httpRequest(mcpUrl('/api/mcp/jira/link-types'))
            ]);
            result = { issue_types: issueTypes, users, epics, sprints, link_types: linkTypes };
            break;
          case 'jira_list_issue_types':
            result = await httpRequest(mcpUrl('/api/mcp/jira/issue-types', `projectKey=${args.project_key}`));
            break;
          case 'jira_list_create_fields':
            result = await httpRequest(mcpUrl('/api/mcp/jira/create-fields', `projectKey=${args.project_key}&issueTypeId=${args.issue_type_id}`));
            break;
          case 'jira_list_users':
            result = await httpRequest(mcpUrl('/api/mcp/jira/users', `projectKey=${args.project_key}`));
            break;
          case 'jira_list_epics':
            result = await httpRequest(mcpUrl('/api/mcp/jira/epics', `projectKey=${args.project_key}`));
            break;
          case 'jira_list_sprints':
            result = await httpRequest(mcpUrl('/api/mcp/jira/sprints', `projectKey=${args.project_key}`));
            break;
          case 'jira_list_link_types':
            result = await httpRequest(mcpUrl('/api/mcp/jira/link-types'));
            break;
          case 'jira_create_issue':
            result = await httpRequest(mcpUrl('/api/mcp/jira/issue'), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(args)
            });
            break;
          default:
            sendResponse({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${name}` } });
            return;
        }

        sendResponse({
          jsonrpc: '2.0', id,
          result: { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] }
        });
      } catch (error) {
        sendResponse({
          jsonrpc: '2.0', id,
          result: { content: [{ type: 'text', text: `Error: ${error.message}` }], isError: true }
        });
      }
      break;

    default:
      if (id) {
        sendResponse({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
      }
      break;
  }
}

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  try {
    handleRequest(JSON.parse(line));
  } catch (error) {
    process.stderr.write(`Parse error: ${error.message}\n`);
  }
});
