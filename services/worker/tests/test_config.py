import pytest

from taskflow_worker.config import ConfigError, Settings

ENV = {
    "DATABASE_URL": "postgresql+asyncpg://user:s3cret@db/analytics",
    "AMQP_URL": "amqp://user:s3cret@broker/",
}


def test_reads_values_and_the_default_port():
    settings = Settings.from_env(ENV)

    assert settings.database_url == ENV["DATABASE_URL"]
    assert settings.grpc_port == 50051
    assert "s3cret" not in repr(settings)


def test_reads_values_from_files(tmp_path):
    path = tmp_path / "amqp_url"
    path.write_text(ENV["AMQP_URL"] + "\n")

    settings = Settings.from_env(
        {"DATABASE_URL": ENV["DATABASE_URL"], "AMQP_URL_FILE": str(path), "GRPC_PORT": "6000"}
    )

    assert settings.amqp_url == ENV["AMQP_URL"]
    assert settings.grpc_port == 6000


@pytest.mark.parametrize(
    "overrides",
    [
        {"DATABASE_URL": ""},
        {"DATABASE_URL": "postgresql://user:s3cret@db/analytics"},
        {"AMQP_URL": "http://user:s3cret@broker/"},
        {"AMQP_URL": "", "AMQP_URL_FILE": "/does/not/exist"},
        {"GRPC_PORT": "0"},
        {"GRPC_PORT": "s3cret"},
    ],
    ids=str,
)
def test_invalid_configuration_fails_without_leaking_values(overrides):
    with pytest.raises(ConfigError) as error:
        Settings.from_env(ENV | overrides)

    assert "s3cret" not in str(error.value)
