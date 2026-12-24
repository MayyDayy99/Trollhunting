# The tests on your own machine

GitHub runs the tests of every pull request on a small machine of its own, without a graphics card. That takes 8 to 9
minutes, most of them for the browser playthrough. This folder does the same job on a machine of yours: a GitHub Actions
runner in a Docker box that holds everything the tests need. On four cores of 2.1 GHz the same steps take about 5
minutes, on a faster processor less.

You need Docker (Docker Desktop on Windows and Mac), about 6 GB of disk, and 2 GB of memory while a job runs.

## Start

1. **Keep strangers out first.** On GitHub: *Settings → Actions → General*, under *Approval for running fork pull request
   workflows from contributors* choose **Require approval for all external contributors**, then *Save*. The reason is
   below, under *How safe is this?*
2. *Settings → Actions → Runners → New self-hosted runner*. That page shows a command with `--token` and a code after it.
   Copy the code; it is good for one hour. You do not need anything else from that page.
3. On the machine that shall run the tests:

   ```
   cd tools/ci-runner
   docker compose run --rm runner register CODE
   docker compose up -d
   ```

   The first command builds the box, which takes a few minutes. After the second one the runner shows up as *Idle* on the
   page of step 2.
4. *Settings → Secrets and variables → Actions → Variables → New repository variable*: name `CI_RUNNER`, value
   `trollhunting`.

That is all: the next pull request is tested on your machine. The box starts again together with Docker.

| | |
|---|---|
| What is it doing? | `docker compose logs -f` |
| Stop it, start it again | `docker compose stop`, `docker compose start` |
| Back to GitHub's machines | delete the variable `CI_RUNNER` |
| A second machine | the same steps, but with a name of its own: `register CODE studio` |
| Leave it fewer cores | `docker update --cpus 4 trollhunting-ci-runner-1` |
| This folder has changed | `docker compose up -d --build` |
| Remove everything | delete `CI_RUNNER`, delete the runner on the page of step 2, then `docker compose down -v --rmi all` |

**While your machine is off the tests wait**, up to a day; after that GitHub marks them as failed. Delete the variable when
it stays off for longer. GitHub also forgets a runner that it has not heard from for 14 days: then repeat steps 2 and 3.

The job that publishes the game stays on GitHub's machine, so that a release goes out even while yours is off (it takes
less than a minute). A second variable, `DEPLOY_RUNNER` with the value `trollhunting`, brings it over as well.

## How safe is this?

GitHub advises against own runners for public repositories: anybody can open a pull request here, and testing it means
running its code. Three things stand in the way.

- **Your approval.** With the setting of step 1 nothing from outside starts before you allow it. Before you do, look at what
  the pull request changes under `.github/`.
- **GitHub's machine for strangers.** The workflow sends pull requests from other people's repositories to GitHub's machine.
  This alone is no protection, because a pull request may change the workflow too.
- **The box.** What runs in it sees none of your folders, has no administrator rights and cannot control Docker. It can use
  the internet and reach your home network like any other program on your machine, so do not put it into a network with
  things that must stay out of reach.
