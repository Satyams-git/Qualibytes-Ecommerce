// =============================================================
// QualiBytesShop - CI pipeline
//
//   checkout -> skip CI commits -> unit tests -> build images
//   -> Trivy scan -> push to Docker Hub -> update image tags in Git
//
// Deployment is done by Argo CD (GitOps): this pipeline only commits the
// new image tags to kubernetes/overlays/dev, and Argo CD deploys them to
// the DEV namespace. Prod is updated later by a promotion pull request
// (scripts/promote-to-prod.sh), never directly by this pipeline.
//
// Shared library: your fork of jenkins-shared-library (see README, step 3.4).
// It is pinned to a release tag, so a change on the library's main
// branch cannot break this pipeline unexpectedly.
// =============================================================
@Library('Shared@v2.0.0') _

pipeline {
    agent any

    options {
        // The repository is checked out once, in the Checkout stage
        skipDefaultCheckout(true)
        // Two builds pushing tag commits at the same time would conflict
        disableConcurrentBuilds()
        buildDiscarder(logRotator(numToKeepStr: '20'))
        timeout(time: 45, unit: 'MINUTES')
    }

    environment {
        // CHANGE-ME: your Docker Hub username
        DOCKERHUB_USER              = 'satyamsri'

        DOCKER_IMAGE_NAME           = "${DOCKERHUB_USER}/qbshop-app"
        DOCKER_MIGRATION_IMAGE_NAME = "${DOCKERHUB_USER}/qbshop-migration"
        DOCKER_IMAGE_TAG            = "${BUILD_NUMBER}"

        // Branch that Argo CD watches (targetRevision in argocd/application.yaml)
        MANIFEST_BRANCH             = 'main'
    }

    stages {

        stage('Checkout') {
            steps {
                clean_ws()
                // Checks out the exact commit that triggered this build
                checkout scm
            }
        }

        // update_k8s_manifests pushes a commit, which triggers the webhook
        // again. Without this check the pipeline would run forever.
        stage('Skip CI Commits') {
            steps {
                script {
                    env.SKIP_BUILD = skip_ci_commit() ? 'true' : 'false'
                    if (env.SKIP_BUILD == 'true') {
                        currentBuild.result = 'NOT_BUILT'
                        currentBuild.description = 'Skipped: image tag commit from Jenkins'
                    }
                }
            }
        }

        stage('Unit Tests') {
            when { expression { env.SKIP_BUILD != 'true' } }
            steps {
                run_tests()
            }
        }

        stage('Build Docker Images') {
            when { expression { env.SKIP_BUILD != 'true' } }
            parallel {
                stage('App Image') {
                    steps {
                        docker_build(
                            imageName: env.DOCKER_IMAGE_NAME,
                            imageTag: env.DOCKER_IMAGE_TAG,
                            dockerfile: 'Dockerfile',
                            context: '.'
                        )
                    }
                }
                stage('Migration Image') {
                    steps {
                        docker_build(
                            imageName: env.DOCKER_MIGRATION_IMAGE_NAME,
                            imageTag: env.DOCKER_IMAGE_TAG,
                            dockerfile: 'scripts/Dockerfile.migration',
                            context: '.'
                        )
                    }
                }
            }
        }

        // Scans the images that will actually run in the cluster.
        //
        // failOnVulnerabilities: false marks the build UNSTABLE (yellow)
        // instead of failing it. This app still runs on Next.js 14, which no
        // longer receives security fixes, so Trivy will report findings
        // until the app is upgraded to a supported Next.js version. After
        // that upgrade, set this to true so new findings stop the pipeline.
        stage('Security Scan (Trivy)') {
            when { expression { env.SKIP_BUILD != 'true' } }
            steps {
                trivy_scan(
                    image: "${env.DOCKER_IMAGE_NAME}:${env.DOCKER_IMAGE_TAG}",
                    severity: 'HIGH,CRITICAL',
                    failOnVulnerabilities: false
                )
                trivy_scan(
                    image: "${env.DOCKER_MIGRATION_IMAGE_NAME}:${env.DOCKER_IMAGE_TAG}",
                    severity: 'HIGH,CRITICAL',
                    failOnVulnerabilities: false
                )
            }
        }

        stage('Push Docker Images') {
            when { expression { env.SKIP_BUILD != 'true' } }
            parallel {
                stage('Push App Image') {
                    steps {
                        docker_push(
                            imageName: env.DOCKER_IMAGE_NAME,
                            imageTag: env.DOCKER_IMAGE_TAG,
                            credentials: 'docker-hub-credentials'
                        )
                    }
                }
                stage('Push Migration Image') {
                    steps {
                        docker_push(
                            imageName: env.DOCKER_MIGRATION_IMAGE_NAME,
                            imageTag: env.DOCKER_IMAGE_TAG,
                            credentials: 'docker-hub-credentials'
                        )
                    }
                }
            }
        }

        stage('Update Kubernetes Manifests') {
            when { expression { env.SKIP_BUILD != 'true' } }
            steps {
                update_k8s_manifests(
                    imageTag: env.DOCKER_IMAGE_TAG,
                    images: [env.DOCKER_IMAGE_NAME, env.DOCKER_MIGRATION_IMAGE_NAME],
                    // Only the dev environment is updated automatically
                    manifestsPath: 'kubernetes/overlays/dev',
                    branch: env.MANIFEST_BRANCH,
                    gitCredentials: 'github-credentials',
                    gitUserName: 'Jenkins CI',
                    gitUserEmail: 'jenkins@ci.local'
                )
            }
        }
    }

    post {
        always {
            script {
                if (env.SKIP_BUILD != 'true') {
                    generate_reports(
                        projectName: 'QualiBytesShop',
                        imageName: env.DOCKER_IMAGE_NAME,
                        imageTag: env.DOCKER_IMAGE_TAG
                    )
                    // Free disk space: remove this build's images from the agent
                    sh """
                        docker rmi ${env.DOCKER_IMAGE_NAME}:${env.DOCKER_IMAGE_TAG} \
                                   ${env.DOCKER_MIGRATION_IMAGE_NAME}:${env.DOCKER_IMAGE_TAG} || true
                        docker image prune -f || true
                    """
                }
            }
        }
    }
}
