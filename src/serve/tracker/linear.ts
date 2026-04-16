import type { Issue, IssueState, IssueTracker, TrackerConfig } from "../types.js";

const LINEAR_API = "https://api.linear.app/graphql";

export class LinearTracker implements IssueTracker {
  name = "linear";
  private apiKey: string;
  private projectId: string;
  private activeStates: string[];

  constructor(config: TrackerConfig) {
    this.apiKey = config.apiKey ?? process.env.LINEAR_API_KEY ?? "";
    if (!this.apiKey) {
      throw new Error(
        "Linear API key required. Set LINEAR_API_KEY env var or tracker.apiKey in WORKFLOW.md"
      );
    }
    this.projectId = config.projectId;
    this.activeStates = config.activeStates;
  }

  async fetchActiveIssues(): Promise<Issue[]> {
    const query = `
      query($projectId: String!, $states: [String!]!) {
        issues(
          filter: {
            project: { id: { eq: $projectId } }
            state: { name: { in: $states } }
          }
          orderBy: updatedAt
        ) {
          nodes {
            id
            identifier
            title
            description
            priority
            state { name }
            labels { nodes { name } }
            assignee { name }
            url
            updatedAt
            branchName
          }
        }
      }
    `;

    const data = await this.gql(query, {
      projectId: this.projectId,
      states: this.activeStates,
    });

    return data.issues.nodes.map(mapIssue);
  }

  async getIssue(id: string): Promise<Issue> {
    const query = `
      query($id: String!) {
        issue(id: $id) {
          id
          identifier
          title
          description
          priority
          state { name }
          labels { nodes { name } }
          assignee { name }
          url
          updatedAt
          branchName
        }
      }
    `;
    const data = await this.gql(query, { id });
    return mapIssue(data.issue);
  }

  async getIssueState(id: string): Promise<IssueState> {
    const query = `
      query($id: String!) {
        issue(id: $id) {
          state { name }
        }
      }
    `;
    const data = await this.gql(query, { id });
    return data.issue.state.name;
  }

  async transitionIssue(id: string, toState: IssueState): Promise<void> {
    // First find the state ID by name
    const statesQuery = `
      query($id: String!) {
        issue(id: $id) {
          team {
            states {
              nodes { id name }
            }
          }
        }
      }
    `;
    const statesData = await this.gql(statesQuery, { id });
    const targetState = statesData.issue.team.states.nodes.find(
      (s: { name: string }) => s.name === toState
    );
    if (!targetState) {
      throw new Error(`State "${toState}" not found for this issue's team`);
    }

    const mutation = `
      mutation($id: String!, $stateId: String!) {
        issueUpdate(id: $id, input: { stateId: $stateId }) {
          success
        }
      }
    `;
    await this.gql(mutation, { id, stateId: targetState.id });
  }

  async addComment(id: string, body: string): Promise<void> {
    const mutation = `
      mutation($id: String!, $body: String!) {
        commentCreate(input: { issueId: $id, body: $body }) {
          success
        }
      }
    `;
    await this.gql(mutation, { id, body });
  }

  private async gql(query: string, variables: Record<string, unknown>): Promise<any> {
    const response = await fetch(LINEAR_API, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: this.apiKey,
      },
      body: JSON.stringify({ query, variables }),
    });

    if (!response.ok) {
      throw new Error(`Linear API error: ${response.status} ${response.statusText}`);
    }

    const json = (await response.json()) as { data?: any; errors?: { message: string }[] };
    if (json.errors?.length) {
      throw new Error(`Linear GraphQL error: ${json.errors.map((e) => e.message).join("; ")}`);
    }

    return json.data;
  }
}

function mapIssue(node: any): Issue {
  return {
    id: node.id,
    identifier: node.identifier,
    title: node.title,
    description: node.description ?? "",
    state: node.state.name,
    priority: node.priority ?? 4,
    labels: node.labels?.nodes?.map((l: { name: string }) => l.name) ?? [],
    assignee: node.assignee?.name,
    url: node.url,
    updatedAt: node.updatedAt,
    branchName: node.branchName,
  };
}
