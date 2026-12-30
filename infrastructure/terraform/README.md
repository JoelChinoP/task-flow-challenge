# Red de TaskFlow en Terraform

Primera parte de la «Base» descrita en [Despliegue en AWS](../../docs/despliegue-aws.md): la red y sus reglas de acceso. **No se ha desplegado.**

## Qué crea

- Una VPC con seis subredes: pública, aplicación y datos, en dos zonas.
- Una ruta a Internet solo para las subredes públicas. Aplicación y datos no la tienen, y no hay NAT Gateway.
- Los grupos de seguridad `alb`, `api`, `worker`, `mq`, `rds-tasks` y `rds-analytics`, más `endpoints`. Las conexiones permitidas entre ellos están en `local.flows`, en [security_groups.tf](security_groups.tf). El grupo por defecto de la VPC queda sin reglas.
- *Endpoints* para ECR, Secrets Manager, CloudWatch Logs y S3. El de S3 solo permite descargar capas de imágenes de ECR.

No crea roles ni políticas de IAM. Los *outputs* `vpc_id`, `subnet_ids` y `security_group_ids` son la entrada de las partes siguientes.

## Validar sin cuenta de AWS

Con Terraform 1.17, desde esta carpeta:

```sh
terraform fmt -check -recursive
terraform init -backend=false
terraform validate
terraform test
```

`terraform test` usa un proveedor simulado: comprueba las subredes, la ruta a Internet, quién llega a cada base de datos y que desde fuera solo entra CloudFront, sin crear nada.

## Planificar con una cuenta real

El bucket de estado debe existir antes, privado y con versionado. Terraform cifra el estado y lo bloquea.

```sh
terraform init -reconfigure -backend-config="bucket=BUCKET" -backend-config="region=REGION"
terraform plan -var="aws_region=REGION" -var='availability_zones=["ZONA_1","ZONA_2"]' -out=network.tfplan
```

Revisa el plan antes de aplicarlo. Los ocho puntos de red de los *endpoints* de interfaz (cuatro servicios en dos zonas) se cobran por hora, aunque no haya tráfico.

## Límites

- Faltan ECS, ECR, RDS, Amazon MQ, ALB, CloudFront, WAF, secretos, Cloud Map, IAM y alarmas.
- La lista de CloudFront incluye cualquier distribución, también las ajenas. La cabecera secreta del ALB, pendiente, es la que limita el acceso a la propia.
- No hay acceso de administración a RDS ni al broker. Crear los roles y cargar la topología de RabbitMQ requerirá una vía temporal.
- Los *endpoints* de ECR, Secrets Manager y Logs usan la política por defecto. Conviene limitarlos a la cuenta propia y probar entonces el arranque de las tareas.
- No hay VPC Flow Logs, porque necesitan un rol de IAM o un bucket de destino.
- Sirve para regiones comerciales de AWS con al menos dos zonas. No para China ni GovCloud.
