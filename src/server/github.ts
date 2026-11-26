import "server-only";
import { portfolio } from "@/config/portfolio";

type GithubRepository = {
  name: string;
  description: string | null;
  html_url: string;
  language: string | null;
  stargazers_count: number;
  updated_at: string;
  fork: boolean;
};

type GithubProfile = {
  name: string | null;
  bio: string | null;
  html_url: string;
  public_repos: number;
  followers: number;
};

export async function getGithubOverview() {
  if (!portfolio.githubUsername) {
    return { configured: false as const };
  }

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "personal-portfolio",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  const [profileResponse, repositoriesResponse] = await Promise.all([
    fetch(`https://api.github.com/users/${encodeURIComponent(portfolio.githubUsername)}`, {
      headers,
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(8000),
    }),
    fetch(
      `https://api.github.com/users/${encodeURIComponent(portfolio.githubUsername)}/repos?sort=updated&per_page=12`,
      {
        headers,
        next: { revalidate: 3600 },
        signal: AbortSignal.timeout(8000),
      },
    ),
  ]);

  if (!profileResponse.ok || !repositoriesResponse.ok) {
    throw new Error("GitHub data is unavailable.");
  }

  const profile = (await profileResponse.json()) as GithubProfile;
  const repositories = ((await repositoriesResponse.json()) as GithubRepository[])
    .filter(
      (repository) =>
        !repository.fork && repository.name.toLowerCase() !== portfolio.githubUsername.toLowerCase(),
    )
    .slice(0, 6);

  return {
    configured: true as const,
    profile: {
      name: profile.name,
      bio: profile.bio,
      url: profile.html_url,
      publicRepositories: profile.public_repos,
      followers: profile.followers,
    },
    selectedStars: repositories.reduce((total, repository) => total + repository.stargazers_count, 0),
    languages: [...new Set(repositories.map((repository) => repository.language).filter(Boolean))],
    repositories: repositories.map((repository) => ({
      name: repository.name,
      description: repository.description,
      url: repository.html_url,
      language: repository.language,
      stars: repository.stargazers_count,
      updatedAt: repository.updated_at,
    })),
  };
}
