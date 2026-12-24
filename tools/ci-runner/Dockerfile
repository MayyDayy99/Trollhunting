# A GitHub Actions runner in a box of its own, with everything .github/workflows/test.yml needs (README.md beside this file).
# Playwright's image brings Ubuntu, git, Node and the browsers.
FROM mcr.microsoft.com/playwright:v1.64.1-noble

# The tests ask for Google Chrome, as on GitHub's machines: they get the Chromium of this image under that name.
RUN mkdir -p /opt/google/chrome \
 && ln -s /ms-playwright/chromium-*/chrome-linux*/chrome /opt/google/chrome/chrome \
 && /opt/google/chrome/chrome --version

# There is no graphics card in here. Mesa's software driver draws the game in about half the time the one inside of Chrome needs;
# the browser tests take it when E2E_ANGLE says so.
RUN apt-get update && apt-get install -y --no-install-recommends mesa-vulkan-drivers && rm -rf /var/lib/apt/lists/*
ENV E2E_ANGLE=vulkan

# The newest runner program. Later it keeps itself up to date.
RUN useradd --create-home runner && cd /home/runner \
 && version=$(git ls-remote --tags --sort=-v:refname https://github.com/actions/runner 'v2.*' | head -1 | sed 's,.*/v,,') \
 && arch=$(dpkg --print-architecture | sed 's/amd64/x64/') \
 && curl -fsSL -o /tmp/runner.tgz "https://github.com/actions/runner/releases/download/v$version/actions-runner-linux-$arch-$version.tar.gz" \
 && tar xzf /tmp/runner.tgz && rm /tmp/runner.tgz \
 && ./bin/installdependencies.sh && rm -rf /var/lib/apt/lists/* \
 && chown -R runner:runner .

COPY --chmod=755 ci-runner.sh /usr/local/bin/ci-runner
# a checkout on Windows may have given the script Windows line ends
RUN sed -i 's/\r$//' /usr/local/bin/ci-runner

USER runner
WORKDIR /home/runner
# lets a stopped box say goodbye to GitHub instead of just disappearing
ENV RUNNER_MANUALLY_TRAP_SIG=1
ENTRYPOINT ["ci-runner"]
